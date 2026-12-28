import { useSyncExternalStore } from "react";
import { closeEnough } from "./compare-tastes";
import { type Cups, type Group, nameOf, rounded } from "./list-places";
import { eachPerson, namesOf, readNamed, visitsWith } from "./people";
import { type Entry, type Kind, today } from "./places";
import type { Sharer } from "./sharing";
import { enoughVisits } from "./taste";
import type { Town } from "./towns";
import { checkTwin, type TwinCheck } from "./twin";
import { whereIs } from "./towns-been";
import { metresBetween } from "./uk-places";
import { aroundNow, cupsAt, openedBy, type WholeMeal } from "./whole-meal";

// The card after a new visit is saved. It has one fact from the diary, and that is worked out on the phone,
// sent nowhere and not kept. When someone tagged you in it, what they gave it takes the place of the fact. So
// does what your taste twin gave the place, when nobody did.

export type Saved = {
  /** The visit's. */
  id: string;
  /** The one line about the visit. */
  words: string;
  score: number;
  kind: Kind;
  /** Its name. */
  place: string;
  dish?: string;
  photo?: string;
  /** What the others gave it, which was hidden until now, or what your taste twin gave the place. */
  theirs?: Theirs;
  /** The line below, when it isn't the place and the dish. */
  about?: string;
};
export type Theirs = {
  group: Group;
  /** One person's score, or everyone's average. */
  other: Exclude<NonNullable<Cups["other"]>, { hidden: string[] }>;
  /** Everyone else, when there are several, with their score once they have one. */
  people: { personId: string; score?: number }[];
};

/** Below this there is nothing to cheer about. */
const good = 5;

/** Few enough that each one is rare. All of them end in "th". */
const isRound = (count: number) => count === 10 || count === 25 || (count > 0 && count % 50 === 0);

/** What the card says about a visit that was just saved. `entries` must have the latest first. */
export function afterSaving(
  entries: Entry[],
  id: string,
  day: string,
  sharers: Sharer[] = [],
  opened?: WholeMeal,
  twin?: TwinCheck,
): Saved | undefined {
  const entry = entries.find(({ visit }) => visit.id === id);
  if (!entry) return undefined;
  const { visit, place } = entry;
  const fromMeal = opened && theirsAt(opened);
  const theirs = fromMeal ?? twin?.theirs;
  return {
    id,
    words: fromMeal
      ? besideTheirs(visit.score, fromMeal)
      : twin
        ? twin.words
        : visit.score < good
          ? "Saved to your diary"
          : (roundVisit(entries, entry) ??
            highestThisYear(entries, entry, day) ??
            roundMeal(entries, entry, sharers) ??
            firstInTown(entries, entry) ??
            `Visit ${entries.length} in your diary`),
    score: visit.score,
    kind: place.kind,
    place: place.name,
    dish: visit.dishes[0],
    photo: visit.photos[0],
    ...(theirs && { theirs }),
    ...(!fromMeal && twin && { about: twin.about }),
  };
}

function theirsAt(whole: WholeMeal): Theirs | undefined {
  const { group, parts } = whole;
  const { other } = cupsAt(whole);
  if (!other || "hidden" in other) return undefined;
  const others = group.people.filter(({ id }) => id !== group.me);
  return {
    group,
    other,
    people:
      others.length > 1
        ? others.map(({ id }) => ({
            personId: id,
            score: parts.find(({ personId }) => personId === id)?.visit.score,
          }))
        : [],
  };
}

/** How your score compares with theirs. */
function besideTheirs(mine: number, { group, other, people }: Theirs) {
  // From the scores as they are shown, so that anyone can check it.
  const isClose = (score: number) => rounded(Math.abs(mine - score)) <= closeEnough;
  if ("personId" in other) {
    const name = nameOf(group, other.personId);
    if (isClose(other.score)) return "You two agree";
    return mine > other.score ? `You liked it more than ${name}` : `${name} liked it more than you`;
  }
  const scores = people.flatMap(({ score }) => score ?? []);
  if (scores.every(isClose)) return "You all agree";
  if (scores.every((score) => mine > score)) return "You liked it the most";
  if (scores.every((score) => mine < score)) return "Everyone liked it more than you";
  return "Here’s what everyone thought";
}

/** The hundredth is the one with 99 before it, so one written down after later visits isn't. */
const isLatest = ([latest]: Entry[], { visit }: Entry) => latest?.visit.id === visit.id;

const roundVisit = (entries: Entry[], entry: Entry) =>
  isRound(entries.length) && isLatest(entries, entry)
    ? `Your ${entries.length}th visit`
    : undefined;

function highestThisYear(entries: Entry[], { visit }: Entry, day: string) {
  const year = day.slice(0, 4);
  if (!visit.visitedOn.startsWith(year)) return undefined;
  const others = entries.filter(
    (other) => other.visit.id !== visit.id && other.visit.visitedOn.startsWith(year),
  );
  return others.length >= enoughVisits && others.every((other) => other.visit.score < visit.score)
    ? "Your highest score this year"
    : undefined;
}

function roundMeal(entries: Entry[], entry: Entry, sharers: Sharer[]) {
  const [most] = eachPerson([entry], sharers)
    .map((person) => ({ name: person.name, meals: visitsWith(entries, namesOf(person)) }))
    .filter(({ meals }) => isRound(meals.length) && isLatest(meals, entry))
    .sort((a, b) => b.meals.length - a.meals.length);
  return most && `Your ${most.meals.length}th meal with ${most.name}`;
}

/** No place reaches further than this from the middle of the town it is in, in metres. */
const farthest = 50_000;

function firstInTown(entries: Entry[], { place }: Entry) {
  const others = entries.filter((other) => other.place !== place);
  // Of the very first visit it would say little: most people start where they live.
  if (others.length === 0 || place.visits.length > 1 || !place.position) return undefined;
  const { city } = whereIs(place.position);
  // The nearest town is named far out in the hills too, but nobody would say that they were in it.
  if (!city || metresBetween(place.position, city) > city.km * 1000) return undefined;
  const mayBeThere = ({ place: { position } }: Entry) =>
    !position || (metresBetween(position, city) < farthest && isSame(whereIs(position).city, city));
  return others.some(mayBeThere) ? undefined : `Your first visit in ${city.name}`;
}
const isSame = (a: Town | undefined, b: Town) => a?.name === b.name && a.county === b.county;

let saved: Saved | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function show(next: Saved | undefined) {
  saved = next;
  for (const listener of listeners) listener();
}

/** Call this once the form of a new visit has closed. */
export function showSaved(id: string) {
  const around = aroundNow();
  const entry = around.entries.find(({ visit }) => visit.id === id);
  const opened = entry && openedBy(entry, around);
  const twin = entry && checkTwin(entry, around);
  show(afterSaving(around.entries, id, today(), readNamed(), opened, twin));
}
export const closeSaved = () => show(undefined);
export const useSaved = () => useSyncExternalStore(subscribe, () => saved);
