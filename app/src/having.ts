import { useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { whenOpen } from "./db";
import type { WrittenVisit } from "./draft";
import {
  type Entry,
  type Kind,
  kinds,
  type PlaceInfo,
  samePlace,
  today,
  useEntries,
} from "./places";
import { isListOf, isRecord } from "./records";
import { forgetSetting, readSetting, saveSetting } from "./settings";

// What someone said they are having, after "What should I order?". It stays on this phone until they log the
// visit, or say not to ask.

export type Having = {
  place: PlaceInfo;
  dishes: string[];
  day: string;
};

const isText = (value: unknown): value is string => typeof value === "string";
const isTextOrNone = (value: unknown) => value === undefined || isText(value);
function isHaving(value: unknown): value is Having {
  if (!isRecord(value) || !isRecord(value.place)) return false;
  const { name, kind, overtureId, address, position } = value.place;
  return (
    isText(name) &&
    kinds.includes(kind as Kind) &&
    [overtureId, address].every(isTextOrNone) &&
    (position === undefined || isRecord(position)) &&
    isListOf(value.dishes, isText) &&
    isText(value.day)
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

/** Nobody knows how it was while they are still ordering, so it is asked the next time the app opens. */
let toAsk: Having | undefined;
const listeners = new Set<() => void>();
/** As when the app opens. */
export const readAgain = () => {
  toAsk = readHaving();
  for (const changed of listeners) changed();
};
whenOpen(readAgain);

let wasAway = false;
AppState.addEventListener("change", (state) => {
  if (state === "background") wasAway = true;
  if (state !== "active" || !wasAway) return;
  wasAway = false;
  readAgain();
});

export function saveHaving(having: Omit<Having, "day">) {
  saveSetting("having", JSON.stringify({ ...having, day: today() }));
  toAsk = undefined;
  for (const changed of listeners) changed();
}

export function forgetHaving() {
  forgetSetting("having");
  readAgain();
}

const isLogged = ({ place, day }: Having, entries: Entry[]) =>
  entries.some(({ visit, place: other }) => visit.visitedOn >= day && samePlace(place, other));

/** The meal to ask about, unless they have logged it since. */
export function useHavingToAsk() {
  const having = useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    () => toAsk,
  );
  const entries = useEntries();
  return useMemo(
    () => (having && !isLogged(having, entries) ? having : undefined),
    [having, entries],
  );
}

/** The form, ready to rate. */
export const formFor = ({ dishes, day }: Having): WrittenVisit => ({
  dishes,
  price: "",
  visitedOn: day,
  people: [],
  note: "",
  ticked: [],
  photos: [],
});
