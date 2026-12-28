import { plainName } from "./names";
import type { Sharer } from "./sharing";
import { countOf, type Entry, listed, type Place, today, toDate } from "./places";
import { readSetting } from "./settings";
import { type LovedDish, tasteOf } from "./taste";

// "Your December": what the diary says about a month that is over. The phone works it out by itself, and
// nothing of it reaches our server. See `recap-alerts.ts` for the notification about it.

/** A quieter month gets no recap, no notification and no word about it. */
const enoughVisits = 3;
/** On the 1st, by the phone's own clock. */
const hour = 11;

export type Recap = {
  /** Like 2026-12. */
  month: string;
  visits: number;
  /** The visit with the highest score, the latest of those that are equal. */
  best: Entry;
  /** Those first visited in this month, the one with the best visit first. */
  newPlaces: Place[];
  /** The dish still loved that was had most often, or of those the one from the best visit. */
  loved?: string;
  /** Only someone who was there more than once. */
  mostWith?: { name: string; visits: number };
  /** From the best visit first. */
  photos: string[];
};

/** Until someone turns it off. */
export const isRecapOn = () => readSetting("monthly-recap") !== "off";

const monthOf = (day: string) => day.slice(0, 7);

export const hasRecap = (entries: Entry[], month: string) =>
  entries.filter(({ visit }) => monthOf(visit.visitedOn) === month).length >= enoughVisits;

/** `entries` must have the latest first, as the diary does. */
export function recapOf(
  entries: Entry[],
  month: string,
  sharers: Sharer[] = [],
): Recap | undefined {
  if (!hasRecap(entries, month)) return undefined;
  const { visits, loved, mostWith } = tasteOf(entries, month, sharers);
  const byScore = entries
    .filter(({ visit }) => monthOf(visit.visitedOn) === month)
    .sort((a, b) => b.visit.score - a.visit.score);
  return {
    month,
    visits,
    best: byScore[0]!,
    newPlaces: [...new Set(byScore.map(({ place }) => place))].filter(
      (place) => monthOf(place.visits.at(-1)!.visitedOn) === month,
    ),
    loved: mostLoved(loved, byScore),
    mostWith:
      mostWith && mostWith.visits > 1
        ? { name: mostWith.name, visits: mostWith.visits }
        : undefined,
    photos: byScore.flatMap(({ visit }) => visit.photos),
  };
}

function mostLoved(loved: LovedDish[], byScore: Entry[]) {
  const often = loved.filter(({ times }) => times === loved[0]?.times);
  /** How far down the best visit with it is. */
  const rank = (dish: LovedDish) =>
    byScore.findIndex(
      ({ visit, place }) =>
        place === dish.place &&
        visit.dishes.some((name) => plainName(name) === plainName(dish.name)),
    );
  return often.sort((a, b) => rank(a) - rank(b))[0]?.name;
}

/** The latest month that is over and had enough visits. */
export function lastRecap(entries: Entry[], sharers: Sharer[] = [], day = today()) {
  const months = new Set(entries.map(({ visit }) => monthOf(visit.visitedOn)));
  const month = [...months]
    .filter((one) => one < monthOf(day))
    .sort()
    .reverse()
    .find((one) => hasRecap(entries, one));
  return month === undefined ? undefined : recapOf(entries, month, sharers);
}

/**
 * The next recap to tell someone about, and when. There is only ever one: this month's, or last month's
 * until 11 am on the 1st.
 */
export function nextRecap(entries: Entry[], now = new Date()) {
  return [now.getMonth() - 1, now.getMonth()]
    .map((month) => ({
      month: monthOf(today(new Date(now.getFullYear(), month, 1))),
      at: new Date(now.getFullYear(), month + 1, 1, hour),
    }))
    .find(({ month, at }) => at > now && hasRecap(entries, month));
}

/** "December", or "December 2025" from the next December on. */
export function recapName(month: string, day = today()) {
  const aYearAgo = `${Number(day.slice(0, 4)) - 1}${day.slice(4, 7)}`;
  return toDate(`${month}-01`).toLocaleDateString("en-GB", {
    month: "long",
    ...(month <= aYearAgo && { year: "numeric" }),
  });
}

/** "7 visits, 4 new places". */
export const recapCounts = ({ visits, newPlaces }: Recap) =>
  [
    countOf(visits, "visit"),
    ...(newPlaces.length > 0 ? [countOf(newPlaces.length, "new place")] : []),
  ].join(", ");

/** "Kiln House, Little Fern and 2 more". */
export function newPlacesLine({ newPlaces }: Recap) {
  const names = newPlaces.map(({ name }) => name);
  return names.length > 3
    ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`
    : listed(names);
}

/** Says only what the page has. It shows on a locked phone, so it names no place, dish or person. */
export const recapWords = ({ month, loved, newPlaces }: Recap) => ({
  // It arrives the day after the month ends, so the year is clear.
  title: `Your ${recapName(month, `${month}-28`)} is ready`,
  body: loved
    ? "Your best plate, and the dishes you loved."
    : newPlaces.length > 0
      ? "Your best plate, and what was new to you."
      : "See your best plate of the month.",
});

/**
 * The place the shared picture may name. One added by hand may be called after a person, such as "Nan's
 * kitchen", and people are never in the picture.
 */
export const namedInPicture = ({ best: { place } }: Recap) =>
  place.overtureId ? place.name : undefined;
