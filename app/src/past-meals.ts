import { detailsOf, type PhotoDetails } from "./photo-details";
import { maxPhotos } from "./photos";
import { monthAndYear, monthName } from "./places";
import type { Position } from "./squares";
import { metresBetween } from "./uk-places";

// Several past meals from one pick of photos: which photos belong together, and handing them to the screen
// that goes through them. All of it stays in memory, because it says where each was taken. See
// docs/adr/2026-12-26-photos-suggest-the-day-and-place.md.

/** As many as may be picked at once. */
export const mostPicked = 30;

export type PickedPhoto = PhotoDetails & { uri: string };

/** One time at one place. Without a day, someone has to say it. */
export type PastMeal = PhotoDetails & { photos: PickedPhoto[] };

/** Photos taken this close together are from the same place. Indoors, a phone can be tens of metres out. */
const samePlaceWithin = 120;
const areNear = (a: Position, b: Position) => metresBetween(a, b) <= samePlaceWithin;

type Group = { day?: string; photos: PickedPhoto[] };
const isAt = ({ photos }: Group, at: Position) =>
  photos.some(({ position }) => position && areNear(position, at));
const saysWhere = ({ photos }: Group) => photos.some(({ position }) => position);

/** Puts the photos of each day and place together, the latest day first, and those without a day last. */
export function sortIntoMeals(photos: PickedPhoto[]): PastMeal[] {
  const groups: Group[] = [];
  const add = (photo: PickedPhoto, group?: Group) => {
    if (group) group.photos.push(photo);
    else groups.push({ day: photo.day, photos: [photo] });
  };
  const onlyOne = (all: Group[]) => (all.length === 1 ? all[0] : undefined);

  const dated = photos.filter(({ day }) => day);
  for (const photo of dated) {
    const { day, position } = photo;
    if (position) {
      add(
        photo,
        groups.find((group) => group.day === day && isAt(group, position)),
      );
    }
  }
  // Those that don't say where go with the only place of their day. Between two, nobody can tell.
  for (const photo of dated) {
    if (photo.position) continue;
    const onDay = groups.filter(({ day }) => day === photo.day);
    add(photo, onlyOne(onDay.filter(saysWhere)) ?? onDay.find((group) => !saysWhere(group)));
  }
  for (const photo of photos) {
    const { day, position } = photo;
    if (day || !position) continue;
    const there = groups.filter((group) => isAt(group, position));
    add(photo, onlyOne(there) ?? there.find((group) => !group.day));
  }
  const silent = photos.filter(({ day, position }) => !day && !position);
  if (silent.length > 0) {
    const only = onlyOne(groups);
    if (only) only.photos.push(...silent);
    else groups.push({ photos: silent });
  }
  return (
    groups
      // Without a day, "" is the earliest.
      .sort((a, b) => (b.day ?? "").localeCompare(a.day ?? ""))
      .map(({ day, photos: all }) => ({
        day,
        position: all.find(({ position }) => position)?.position,
        photos: all,
      }))
  );
}

/** What the phone gave for each photo, with only the day and the place of all that is inside. */
export const pickedFrom = (
  assets: { uri: string; exif?: Record<string, unknown> | null }[],
): PickedPhoto[] => assets.map(({ uri, exif }) => ({ uri, ...detailsOf(exif) }));

/** Whether they are more than the form for one visit can hold. */
export const areSeveralMeals = (photos: PickedPhoto[]) =>
  photos.length > maxPhotos || sortIntoMeals(photos).length > 1;

let waiting: PickedPhoto[] = [];
/** Leaves picked photos for the screen of past meals, which opens next. */
export const leavePicked = (photos: PickedPhoto[]) => {
  waiting = photos;
};
export const readPicked = () => waiting;

/** "From March to December", with the year for any other than this one. */
export function spanOf(days: string[]) {
  const months = days.map((day) => day.slice(0, 7)).sort();
  const [first, last] = [months[0]!, months.at(-1)!];
  if (first === last) return `In ${monthName(`${first}-01`)}`;
  const isOneYear = first.slice(0, 4) === last.slice(0, 4);
  // One year is said once, and two are both said.
  return isOneYear
    ? `From ${monthAndYear(first).split(" ")[0]} to ${monthName(`${last}-01`)}`
    : `From ${monthAndYear(first)} to ${monthAndYear(last)}`;
}
