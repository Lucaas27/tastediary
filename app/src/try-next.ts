import { useMemo, useSyncExternalStore } from "react";
import { useProfile } from "./account";
import { mayHave, type Tried } from "./best-dishes";
import { type DishGroup, isInGroup } from "./dish-groups";
import { useHidden } from "./hidden-scores";
import type { SharedPlace } from "./list-places";
import { readListContent, subscribe, useLists } from "./lists";
import { useMeals } from "./meals";
import { listed, samePlace, usePlaces, useWants } from "./places";
import { useAccounts } from "./table-people";
import { sharedIn, sharersIn } from "./where-to-eat";

/** Somewhere to have the dish next, and why: you added it, or someone you know had it there. */
export type Next = {
  place: SharedPlace["place"];
  /** When it is in your own diary. */
  id?: string;
  isWanted: boolean;
  /** Who had it there. */
  people: string[];
};

/**
 * Only places you added yourself, or where someone in your lists or at your table had one. Nobody knows
 * what a place serves, so it never guesses at any others.
 */
export function useTryNext(group: DishGroup, tried: Tried[]): Next[] {
  const me = useProfile()?.id;
  const wants = useWants();
  const been = usePlaces();
  const { lists } = useLists();
  const { meals } = useMeals();
  const accounts = useAccounts();
  const hidden = useHidden();
  /** Each list that this phone has read, so that a new answer counts at once. */
  const read = useSyncExternalStore(subscribe, () =>
    lists.map(({ id }) => `${id}@${readListContent(id)?.asOf ?? 0}`).join(" "),
  );
  return useMemo(() => {
    const found: Next[] = wants
      .filter((want) => mayHave(want, group))
      .map((want) => ({ place: want, id: want.id, isWanted: true, people: [] }));
    const nameOf = (id: string) => {
      const known = accounts.find(({ account }) => account.id === id);
      return known && (known.names[0] ?? known.account.name);
    };
    const note = (place: Next["place"], personId: string, dishes: string[]) => {
      const name = personId === me ? undefined : nameOf(personId);
      if (!name || !dishes.some((dish) => isInGroup(dish, group))) return;
      if (tried.some((one) => samePlace(one.place, place))) return;
      const same = found.find((one) => samePlace(one.place, place));
      if (same) {
        if (!same.people.includes(name)) same.people.push(name);
        return;
      }
      const want = wants.find((one) => samePlace(one, place));
      const id = want?.id ?? been.find((one) => samePlace(one, place))?.id;
      found.push({ place, id, isWanted: want !== undefined, people: [name] });
    };
    // Named here only so that a list that was just read counts.
    if (me && read)
      for (const { place, personId, visit } of sharedIn(
        lists,
        sharersIn(lists, me),
        readListContent,
        hidden,
      ))
        if (visit) note(place, personId, visit.dishes);
    for (const { place, personId, visit, parts } of meals) {
      note(place, personId, visit.dishes);
      for (const part of parts) note(place, part.personId, part.visit.dishes);
    }
    return found;
  }, [me, wants, been, lists, meals, accounts, hidden, read, tried, group]);
}

/** Few enough to name each. */
const mostNamed = 2;
export const whyNext = ({ people }: Next, dish: string) =>
  people.length === 0
    ? "On your want to try list"
    : people.length > mostNamed
      ? `${people.length} people you know had ${dish} here`
      : `${listed(people)} had ${dish} here`;
