import { useMemo, useSyncExternalStore } from "react";
import { whenOpen } from "./db";
import type { WrittenVisit } from "./draft";
import { sameName } from "./names";
import { havingWords } from "./order-words";
import {
  type Entry,
  type Kind,
  kinds,
  type PlaceInfo,
  samePlace,
  readEntries,
  today,
  useEntries,
} from "./places";
import { isListOf, isRecord } from "./records";
import { forgetSetting, readSetting, saveSetting } from "./settings";
import { withOtherIds } from "./uk-places";

// What someone said they are having, after "What should I order?". The diary shows it at once, and it stays
// on this phone until they log the visit, or say not to ask.

export type Having = {
  /** Undefined when nobody said where they were, and the phone couldn't tell. */
  place?: PlaceInfo;
  dishes: string[];
  day: string;
  /** Visits of that day that were in the diary already, so they are another meal. Older ones lack it. */
  before?: string[];
};

const isText = (value: unknown): value is string => typeof value === "string";
const isTextOrNone = (value: unknown) => value === undefined || isText(value);
function isHaving(value: unknown): value is Having {
  return (
    isRecord(value) &&
    (value.place === undefined || isPlace(value.place)) &&
    isListOf(value.dishes, isText) &&
    isText(value.day) &&
    (value.before === undefined || isListOf(value.before, isText))
  );
}
function isPlace(value: unknown) {
  if (!isRecord(value)) return false;
  const { name, kind, overtureId, address, position } = value;
  return (
    isText(name) &&
    kinds.includes(kind as Kind) &&
    [overtureId, address].every(isTextOrNone) &&
    (position === undefined || isRecord(position))
  );
}

export function readHaving(): Having | undefined {
  try {
    const saved: unknown = JSON.parse(readSetting("having") ?? "null");
    return isHaving(saved) ? saved : undefined;
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

let having: Having | undefined;
const listeners = new Set<() => void>();
/** As when the app opens. */
export const readAgain = () => {
  having = readHaving();
  for (const changed of listeners) changed();
};
whenOpen(readAgain);

export function saveHaving({ place, dishes }: Pick<Having, "place" | "dishes">) {
  const day = today();
  const before = readEntries()
    .filter(({ visit }) => visit.visitedOn >= day)
    .map(({ visit }) => visit.id);
  saveSetting("having", JSON.stringify({ place, dishes, day, before } satisfies Having));
  readAgain();
}

export function forgetHaving() {
  forgetSetting("having");
  readAgain();
}

/**
 * Whether a visit that came since is that meal: one to the same place. Without a place, any of that day is,
 * and a later one with a dish of it.
 */
const isLogged = ({ place, day, dishes, before = [] }: Having, entries: Entry[]) =>
  entries.some(({ visit, place: other }) => {
    if (visit.visitedOn < day || before.includes(visit.id)) return false;
    if (place) return samePlace(withOtherIds(place), other);
    return (
      visit.visitedOn === day ||
      visit.dishes.some((dish) => dishes.some((one) => sameName(one, dish)))
    );
  });

/** They are still eating on the day itself, so nobody asks how it was before the next. */
export const havingLine = ({ place, dishes, day }: Having) =>
  day === today() && dishes.length > 0
    ? havingWords.now(dishes, place?.name)
    : havingWords.ask(place?.name);

/** The meal to log, unless they have since. */
export function useHaving() {
  const meal = useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    () => having,
  );
  const entries = useEntries();
  return useMemo(() => (meal && !isLogged(meal, entries) ? meal : undefined), [meal, entries]);
}

/** The form, ready to rate. */
export const formFor = ({
  dishes,
  day,
  people = [],
  guessed,
}: Having & Pick<Partial<WrittenVisit>, "people" | "guessed">): WrittenVisit => ({
  dishes,
  price: "",
  visitedOn: day,
  people,
  ...(guessed?.length && { guessed }),
  note: "",
  ticked: [],
  photos: [],
});
