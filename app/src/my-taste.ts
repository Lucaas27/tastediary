import { useSyncExternalStore } from "react";
import { whenOpen } from "./db";
import { sameName } from "./names";
import { isListOf, isRecord } from "./records";
import { forgetSetting, readSetting, saveSetting } from "./settings";

// What someone says they like, are not keen on and never eat. It stays on this phone, in no account.
// Only "What should I order?" uses it.

export type MyTaste = { loves: string[]; notKeen: string[]; neverEats: string[] };
export type TasteList = keyof MyTaste;

export const noTaste: MyTaste = { loves: [], notKeen: [], neverEats: [] };
export const isEmpty = ({ loves, notKeen, neverEats }: MyTaste) =>
  loves.length + notKeen.length + neverEats.length === 0;

/** What the server takes. */
export const mostInList = 20;
export const longestFood = 80;

const isText = (value: unknown): value is string => typeof value === "string";
function read(): MyTaste | undefined {
  try {
    const saved: unknown = JSON.parse(readSetting("taste") ?? "null");
    if (!isRecord(saved)) return undefined;
    const { loves, notKeen, neverEats } = saved;
    return isListOf(loves, isText) && isListOf(notKeen, isText) && isListOf(neverEats, isText)
      ? { loves, notKeen, neverEats }
      : undefined;
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

let taste: MyTaste | undefined;
const listeners = new Set<() => void>();
const reload = () => {
  taste = read();
  for (const changed of listeners) changed();
};
whenOpen(reload);

/** Undefined until someone keeps one. */
export const useMyTaste = () =>
  useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    () => taste,
  );

export function saveTaste(next: MyTaste) {
  if (isEmpty(next)) forgetSetting("taste");
  else saveSetting("taste", JSON.stringify(next));
  reload();
}

export function forgetTaste() {
  forgetSetting("taste");
  reload();
}

const has = (list: string[], food: string) => list.some((one) => sameName(one, food));

/** Adds what was said, and takes nothing away. What was already chosen stays where it was. */
export function withMore(now: MyTaste, said: MyTaste): MyTaste {
  const add = (list: TasteList) =>
    [
      ...now[list],
      ...said[list].filter(
        (food) =>
          !has(now[list], food) &&
          // Never eating something counts, whatever else they said about it.
          (list === "neverEats" ||
            !Object.values(now)
              .flat()
              .some((one) => sameName(one, food))),
      ),
    ].slice(0, mostInList);
  return { loves: add("loves"), notKeen: add("notKeen"), neverEats: add("neverEats") };
}
