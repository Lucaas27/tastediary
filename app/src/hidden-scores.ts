import { useMemo } from "react";
import { useBestWith } from "./best-with";
import { entryKey, type Hidden } from "./list-places";
import { beforeVisitsShow, type SharedEntry } from "./lists";
import { mealsNow, refreshMeals } from "./meals";
import type { Entry } from "./places";
import { readSharing, sharesMeals, useAverages } from "./sharing";
import { useTopThree } from "./top-three";
import { arrivalsNow, idsOnPhone, useArrivals } from "./uk-places";
import { type Around, useAround, wholeMeal } from "./whole-meal";

// Someone tagged you in a visit. What the others gave it stays hidden until you say how it was for you.
// `whole-meal.ts` leaves it out of the visit itself, and this file finds it everywhere else: in lists,
// averages and best places. The server has nothing to do with it: these people already share their scores,
// and this only makes them worth waiting for. See docs/adr/2026-12-28-their-score-waits-for-yours.md.

type AllHidden = {
  visits: Hidden;
  /** A person and a real place, as `atPlace` puts them together. */
  places: ReadonlySet<string>;
};
const atPlace = (personId: string, overtureId: string) => `${personId} ${overtureId}`;

/** Every visit on this phone whose score is hidden from you, with the meal to add yours to. */
export function hiddenIn(around: Around): AllHidden {
  const visits = new Map<string, string>();
  const places = new Set<string>();
  for (const meal of around.meals) {
    const whole = wholeMeal(meal, around);
    if (!whole?.isHidden) continue;
    // Someone at the meal may have the place under another of its IDs.
    const ids = idsOnPhone(whole.place);
    for (const part of whole.parts) {
      visits.set(entryKey(part), entryKey(whole));
      // Their average there could be this one score.
      for (const id of ids) places.add(atPlace(part.personId, id));
    }
  }
  return { visits, places };
}

/** Several parts of a screen ask, and each meal is looked for in the whole diary. */
let last:
  | { meals: Around["meals"]; entries: Entry[]; me?: string; arrived: number; found: AllHidden }
  | undefined;
function hiddenOnce(around: Around) {
  const { meals, entries, me } = around;
  // More squares can tell that two IDs are one place.
  const arrived = arrivalsNow();
  if (
    last?.meals !== meals ||
    last.entries !== entries ||
    last.me !== me ||
    last.arrived !== arrived
  )
    last = { meals, entries, me, arrived, found: hiddenIn(around) };
  return last.found;
}
function useAllHidden() {
  useArrivals();
  return hiddenOnce(useAround());
}

/** Whether someone's average for a real place is hidden from you. */
export type IsHidden = (personId: string, overtureId: string) => boolean;
const hiddenAt =
  (places: AllHidden["places"]): IsHidden =>
  (personId, overtureId) =>
    places.has(atPlace(personId, overtureId));
export const isHiddenIn = (around: Around) => hiddenAt(hiddenOnce(around).places);
export function useIsHidden() {
  const { places } = useAllHidden();
  return useMemo(() => hiddenAt(places), [places]);
}

/** For `groupPlaces` and `sharedIn`. */
export const useHidden = () => useAllHidden().visits;

/** `useAverages`, with no score where it is hidden. They have still been there. */
export function useShownAverages(town: Parameters<typeof useAverages>[0]) {
  const averages = useAverages(town);
  const { places } = useAllHidden();
  return useMemo(
    () =>
      averages.map((one) =>
        places.has(atPlace(one.personId, one.overtureId)) ? { ...one, score: undefined } : one,
      ),
    [averages, places],
  );
}

/** `useTopThree`, without the places where it is hidden: being one of the best would say enough. */
export function useShownTopThree(personId?: string) {
  const best = useTopThree(personId);
  const { places } = useAllHidden();
  return best.filter(({ key }) => !personId || !places.has(atPlace(personId, key)));
}

/** `useBestWith`, with the same places left out of what others chose. */
export function useShownBestWith() {
  const all = useBestWith();
  const { places } = useAllHidden();
  return useMemo(
    () => ({
      ...all,
      theirs: all.theirs.map((one) =>
        one.places
          ? {
              ...one,
              places: one.places.filter(
                ({ overtureId }) => !overtureId || !places.has(atPlace(one.person, overtureId)),
              ),
            }
          : one,
      ),
    }),
    [all, places],
  );
}

/**
 * A list can bring a visit before this phone hears that it tags you. So with a new one from someone at your
 * table, it asks for their meals first.
 */
async function hearFirst(entries: SharedEntry[]) {
  const table = new Set(
    readSharing()
      .people.filter(sharesMeals)
      .map(({ id }) => id),
  );
  const known = new Set(
    mealsNow()
      .meals.flatMap((meal) => [meal, ...meal.parts])
      .map(entryKey),
  );
  const isNews = (entry: SharedEntry) =>
    entry.visit && table.has(entry.personId) && !known.has(entryKey(entry));
  // Without an answer, the list still opens.
  if (entries.some(isNews)) await refreshMeals().catch(() => undefined);
}
beforeVisitsShow(hearFirst);
