import { useSyncExternalStore } from "react";
import { eachPerson, namesOf, readNamed, visitsWith } from "./people";
import { type Entry, type Kind, readEntries, today } from "./places";
import type { Sharer } from "./sharing";
import { enoughVisits } from "./taste";
import type { Town } from "./towns";
import { whereIs } from "./towns-been";
import { metresBetween } from "./uk-places";

// The card after a new visit is saved. It has one fact from the diary, and that is worked out on the phone,
// sent nowhere and not kept.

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
): Saved | undefined {
  const entry = entries.find(({ visit }) => visit.id === id);
  if (!entry) return undefined;
  const { visit, place } = entry;
  return {
    id,
    words:
      visit.score < good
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
  };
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
export const showSaved = (id: string) => show(afterSaving(readEntries(), id, today(), readNamed()));
export const closeSaved = () => show(undefined);
export const useSaved = () => useSyncExternalStore(subscribe, () => saved);
