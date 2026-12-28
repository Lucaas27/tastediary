import { useFocusEffect } from "expo-router";
import { useCallback, useSyncExternalStore } from "react";
import { readAccount, useProfile } from "./account";
import type { Tried } from "./best-dishes";
import type { DishGroup } from "./dish-groups";
import type { SharedPlace } from "./list-places";
import { ask, keep, recall, subscribe as subscribeToKept } from "./lists";
import { samePlace } from "./places";
import { isPlace, isRecord, sharedPlace } from "./records";

// Finding your best of a dish with people at your table. Everyone keeps their own order, and two people see
// each other's once both chose the other for that dish. The server decides, and the phone never saves what
// others chose, so it goes as soon as someone stops.

type Info = SharedPlace["place"];
/** Someone who chose you for a dish. Their places, the best first, are missing until you chose them too. */
export type Theirs = { dish: DishGroup; person: string; places?: Info[] };
export type BestWith = {
  /** Whom you chose, for which dish. */
  mine: { dish: DishGroup; person: string }[];
  theirs: Theirs[];
};

const nobody: BestWith = { mine: [], theirs: [] };
let known: { me: string; all: BestWith } | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const myId = () => readAccount()?.profile.id;

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const rowsOf = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord) : []);

/** Leaves out what this version can't show, such as a new kind of place. */
function placesFrom(value: unknown): Info[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((one: unknown) => {
    // The checks for a diary expect these two.
    const place = isRecord(one) && { ...one, id: "shared", createdAt: "shared" };
    return isPlace(place) ? [sharedPlace(place)] : [];
  });
}

export async function refreshBestWith() {
  const me = myId();
  if (!me) return;
  const answer = await ask("GET", "/best-dishes");
  if (myId() !== me) return;
  const { mine, theirs } = isRecord(answer) ? answer : {};
  const chosen = <T extends Record<string, unknown>>(one: T) =>
    isText(one.dish) && isText(one.person) ? [{ dish: one.dish, person: one.person }] : [];
  known = {
    me,
    all: {
      mine: rowsOf(mine).flatMap(chosen),
      theirs: rowsOf(theirs).flatMap((one) =>
        chosen(one).map((who) => {
          const places = placesFrom(one.places);
          return { ...who, ...(places && { places }) };
        }),
      ),
    },
  };
  for (const listener of listeners) listener();
}

/** Asked for each time a page with it opens. Without signal, or from an older server, there is nobody. */
export function useBestWith(): BestWith {
  const me = useProfile()?.id;
  const now = useSyncExternalStore(subscribe, () => known);
  useFocusEffect(
    useCallback(() => {
      if (me) refreshBestWith().catch(() => undefined);
    }, [me]),
  );
  return now && now.me === me ? now.all : nobody;
}

/** Says who you find it with, all of them at once. None of them stops it. */
export async function findBestWith(dish: DishGroup, people: string[]) {
  await ask("PUT", "/best-dishes", { dish, people });
  await refreshBestWith().catch(() => undefined);
}

/** Forgets whom you chose for a dish. Nothing to do for someone who chose nobody. */
export async function endBestWith(dish: DishGroup) {
  if (!known?.all.mine.some((one) => one.dish === dish)) return;
  await findBestWith(dish, []);
}

const laterPath = "/best-dishes/not-now";
const none: string[] = [];
const readLater = () => recall<string[]>(laterPath) ?? none;
const laterKey = ({ dish, person }: Pick<Theirs, "dish" | "person">) => `${person} ${dish}`;
/** Hides that someone asks, on this phone. */
export const notNow = (one: Pick<Theirs, "dish" | "person">) =>
  keep(laterPath, [...new Set([...readLater(), laterKey(one)])]);

/** Those who chose you and wait for you to choose them. */
export function useWaiting(theirs: Theirs[]) {
  const later = useSyncExternalStore(subscribeToKept, readLater);
  return theirs.filter((one) => !one.places && !later.includes(laterKey(one)));
}

/** Where a place came for one person, from 0. */
type Came = { person: string; index: number };
export type Together = {
  place: Info;
  came: Came[];
  /** Yours, if you had it there. */
  mine?: Tried;
};

/**
 * Everyone's orders as one. A first place counts as one point, a second as half, a third as a third, and
 * so on, so two people's best comes before one's. `me` may be anything that no person's ID is.
 */
export function together(me: string, mine: Tried[], theirs: Theirs[]): Together[] {
  const found: Together[] = [];
  const note = (place: Info, came: Came, own?: Tried) => {
    const same = found.find((one) => samePlace(one.place, place));
    // Someone can't have one place twice.
    if (same?.came.some(({ person }) => person === came.person)) return;
    if (same) same.came.push(came);
    else found.push({ place, came: [came], ...(own && { mine: own }) });
  };
  mine.forEach((one, index) => note(one.place, { person: me, index }, one));
  for (const { person, places = [] } of theirs)
    places.forEach((place, index) => note(place, { person, index }));
  const points = ({ came }: Together) => came.reduce((sum, { index }) => sum + 1 / (index + 1), 0);
  // Those that come out level keep the order they were found in, which is yours first.
  return found
    .map((one) => ({ one, points: points(one) }))
    .sort((a, b) => b.points - a.points || b.one.came.length - a.one.came.length)
    .map(({ one }) => one);
}

/** Who a place came highest for: "Best for you and Tom". `nameOf` gives "you" for yourself. */
export function highestFor({ came }: Together) {
  const index = Math.min(...came.map((one) => one.index));
  return { index, people: came.filter((one) => one.index === index).map(({ person }) => person) };
}
