import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { readAccount, useProfile } from "./account";
import { type Cups, cupsOf, type Group, nameOf, rounded } from "./list-places";
import { keep, recall, subscribe } from "./lists";
import {
  groupAt,
  isSame,
  type Meal,
  type MealsHere,
  mealsNow,
  type Part,
  refreshMeals,
  useMeals,
} from "./meals";
import { plainName, sameName } from "./names";
import { sharerCalled } from "./people";
import { type Entry, type Joins, readEntries, samePlace, useEntries } from "./places";
import { nameOnPhone, readSharing, type Sharer, sharesMeals, useSharing } from "./sharing";
import { withOtherIds } from "./uk-places";

// Several people can log the same meal, each in their own diary. This puts those visits together, so that
// a screen shows one meal with everyone's scores, and never the same one twice.

export type WholeMeal = {
  /** Whose visit the others joined, and which. */
  personId: string;
  id: string;
  place: Meal["place"];
  visitedOn: string;
  /** Everyone who can be named, whose meal it is first. */
  group: Group;
  /** How many more were there. */
  others: number;
  /** Whoever said how it was: you first, then whose meal it is. */
  parts: ShownPart[];
  /** Your own visit, when you said how it was. */
  mine?: Entry;
  /** Until you say how it was, everyone else's score, ratings and note are left out. See hidden-scores.ts. */
  isHidden: boolean;
};
/** How it was for one person, as far as you may know by now. */
export type ShownPart = Omit<Part, "visit"> & {
  visit: Omit<Part["visit"], "score"> & { score?: number };
};

/** Everything on this phone that says which visits are one meal. */
export type Around = MealsHere & { entries: Entry[]; sharers: Sharer[]; me?: string };
type Which = Pick<Part, "personId" | "id">;

const isPartOf = ({ joins }: Entry["visit"], meal: Meal) =>
  joins?.person === meal.personId && joins.visit === meal.id && joins.agreement === meal.agreement;

/**
 * Whether others joined this visit of yours. Then it is the meal, whatever it says itself: two people may
 * have joined each other's at the same time, and the server took only the first.
 */
const hasParts = ({ mine }: Pick<Around, "mine">, visitId: string) =>
  mine.some(({ id, parts }) => id === visitId && parts.length > 0);

/** What you had, as the others at the meal see it. */
const partOf = ({ visit }: Entry, me = ""): Part => ({
  personId: me,
  id: visit.id,
  visit: { ...visit, note: visit.noteShared ? visit.note : undefined },
});

const withoutScore = ({ visit, ...part }: Part): ShownPart => ({
  ...part,
  visit: { ...visit, score: undefined, dishRatings: [], note: undefined },
});

function fromTheirs(meal: Meal, around: Around): WholeMeal {
  const { entries, sharers, asOf, me } = around;
  const mine = entries.find(({ visit }) => isPartOf(visit, meal) && !hasParts(around, visit.id));
  const { personId, id, place, visit, others } = meal;
  const isHidden = !mine && !loggedApart(meal, around);
  const parts = [{ personId, id, visit }, ...meal.parts];
  return {
    personId,
    id,
    place,
    visitedOn: visit.visitedOn,
    group: groupAt(meal, sharers, asOf),
    others,
    parts: [...(mine ? [partOf(mine, me)] : []), ...(isHidden ? parts.map(withoutScore) : parts)],
    mine,
    isHidden,
  };
}

/** One of your own that someone else sees. Until the server has answered, the visit says who that is. */
function fromMine(entry: Entry, { mine, sharers, asOf, me = "" }: Around): WholeMeal | undefined {
  const { visit, place } = entry;
  const tagged = sharers.filter(
    (one) =>
      sharesMeals(one) &&
      visit.sharedWith?.some(({ id, agreement }) => id === one.id && agreement === one.agreement),
  );
  const { guests, others, parts } = mine.find(({ id }) => id === visit.id) ?? {
    guests: tagged,
    others: visit.people.length - tagged.length,
    parts: [],
  };
  if (!me || guests.length === 0) return undefined;
  return {
    personId: me,
    id: visit.id,
    place,
    visitedOn: visit.visitedOn,
    group: groupAt({ personId: me, guests }, sharers, asOf),
    others,
    parts: [partOf(entry, me), ...parts],
    mine: entry,
    isHidden: false,
  };
}

/** The meal that a visit of yours is, or is part of. Undefined when nobody else sees it. */
export function wholeOf(entry: Entry, around: Around): WholeMeal | undefined {
  const theirs = hasParts(around, entry.visit.id)
    ? undefined
    : around.meals.find((meal) => isPartOf(entry.visit, meal));
  return theirs ? fromTheirs(theirs, around) : fromMine(entry, around);
}

/** The same for anyone's visit. Undefined when this phone has no such meal. */
export function wholeMeal(which: Which, around: Around): WholeMeal | undefined {
  const { meals, mine, entries, me } = around;
  const joined = mine.find(({ parts }) => parts.some((part) => isSame(part, which)));
  const ownId = which.personId === me ? which.id : joined?.id;
  const entry = ownId ? entries.find(({ visit }) => visit.id === ownId) : undefined;
  if (entry) return wholeOf(entry, around);
  const theirs =
    meals.find(({ parts }) => parts.some((part) => isSame(part, which))) ??
    meals.find((meal) => isSame(meal, which));
  return theirs && fromTheirs(theirs, around);
}

/**
 * The meal of someone else's that this new visit of yours says your part of, so that by now you may see
 * what the others gave it. Undefined for any other visit.
 */
export function openedBy(entry: Entry, around: Around): WholeMeal | undefined {
  const joined = wholeOf(entry, around);
  if (joined) return joined.personId === around.me ? undefined : joined;
  const apart = around.meals.find((meal) => loggedApart(meal, around) === entry);
  const whole = apart && wholeMeal(apart, around);
  return whole && { ...whole, parts: [partOf(entry, around.me), ...whole.parts] };
}

export const aroundNow = (): Around => ({
  ...mealsNow(),
  entries: readEntries(),
  sharers: readSharing().people,
  me: readAccount()?.profile.id,
});

export function useAround(): Around {
  const meals = useMeals();
  const entries = useEntries();
  const sharers = useSharing().people;
  return useMemo(
    () => ({ ...meals, entries, sharers, me: readAccount()?.profile.id }),
    [meals, entries, sharers],
  );
}

/** The two cups. As in a list, the second is the average once several others have a score. */
export function cupsAt({ parts, group }: WholeMeal): Cups {
  const scores = scoresIn(parts);
  const hidden = parts.filter(({ visit }) => visit.score === undefined);
  return cupsOf({ scores, hidden: hidden.map(({ personId }) => personId) }, group.me);
}
const scoresIn = (parts: ShownPart[]) =>
  parts.flatMap(({ personId, visit: { score } }) =>
    score === undefined ? [] : [{ personId, score }],
  );
/** Undefined while the scores are hidden. */
export function averageAt({ parts }: Pick<WholeMeal, "parts">) {
  const scores = scoresIn(parts);
  if (scores.length === 0) return undefined;
  return rounded(scores.reduce((sum, { score }) => sum + score, 0) / scores.length);
}

/** What the others gave it, for a line on your own visit. Nothing until one of them said so. */
export function othersLine({ parts, group }: WholeMeal) {
  const [first, ...more] = scoresIn(parts).filter(({ personId }) => personId !== group.me);
  if (!first) return undefined;
  if (more.length > 0) return "See how everyone found it";
  return `${nameOf(group, first.personId)} gave it ${first.score}`;
}

export type SharedDish = { name: string; who: string[]; loved: number; notAgain: number };

/** Each dish once, with who had it. Those that most people had first, and then the best loved. */
export function dishesAtMeal(parts: ShownPart[]): SharedDish[] {
  const found = new Map<string, SharedDish>();
  for (const { personId, visit } of parts) {
    for (const name of visit.dishes) {
      const dish = found.get(plainName(name)) ?? { name, who: [], loved: 0, notAgain: 0 };
      found.set(plainName(name), dish);
      // Someone can have had two.
      if (dish.who.includes(personId)) continue;
      dish.who.push(personId);
      const rating = visit.dishRatings.find((one) => sameName(one.dish, name))?.rating;
      if (rating === "loved") dish.loved += 1;
      if (rating === "not-again") dish.notAgain += 1;
    }
  }
  return [...found.values()].sort((a, b) => b.who.length - a.who.length || b.loved - a.loved);
}

/** Your visits with someone and the meals they tagged you in, the newest first and each meal once. */
export function mealsWith(sharer: Sharer | undefined, together: Entry[], around: Around) {
  const ids = new Set(together.map(({ visit }) => visit.id));
  const own = together.map((entry) => ({
    day: entry.visit.visitedOn,
    entry,
    meal: undefined,
    whole: wholeOf(entry, around),
  }));
  const theirs = around.meals
    .filter(({ personId }) => personId === sharer?.id)
    .map((meal) => ({
      day: meal.visit.visitedOn,
      entry: undefined,
      meal,
      whole: wholeMeal(meal, around),
    }))
    .filter(({ whole }) => !whole?.mine || !ids.has(whole.mine.visit.id));
  return [...own, ...theirs].sort((a, b) => b.day.localeCompare(a.day));
}

// Which pairs someone said are two meals. Only on this phone, and gone with the account.
const notSamePath = "/meals/not-same";
const nothing: string[] = [];
const readNotSame = () => recall<string[]>(notSamePath) ?? nothing;
export const useNotSame = () => useSyncExternalStore(subscribe, readNotSame);
const mostKept = 200;
const pairOf = (meal: Which, { visit }: Entry) => `${meal.personId}/${meal.id} ${visit.id}`;
export const sayNotSame = (meal: Which, entry: Entry) =>
  keep(notSamePath, [...readNotSame(), pairOf(meal, entry)].slice(-mostKept));

const isAlike = ({ visit, place }: Entry, meal: Meal) =>
  visit.visitedOn === meal.visit.visitedOn && samePlace(place, withOtherIds(meal.place));

/** What you logged that day of a meal that can't be joined, so that nobody is asked for it twice. */
export const loggedApart = (meal: Meal, { entries }: Around) =>
  meal.canJoin === false ? entries.find((entry) => isAlike(entry, meal)) : undefined;

/** A visit of yours to the same place that day, which may be the same meal. Someone has to say so. */
export function maybeSame(meal: Meal, around: Around, notSame: string[]) {
  if (meal.canJoin === false) return undefined;
  const whole = wholeMeal(meal, around);
  // It is part of another, or you are in it already.
  if (!whole || !isSame(whole, meal) || whole.mine) return undefined;
  return around.entries.find(
    (entry) =>
      isAlike(entry, meal) &&
      !around.meals.some((other) => isPartOf(entry.visit, other)) &&
      !hasParts(around, entry.visit.id) &&
      !notSame.includes(pairOf(meal, entry)),
  );
}

/** The first of these meals that may be the same as a visit of yours: one question at a time. */
export function firstToAsk(rows: { meal?: Meal }[], around: Around, notSame: string[]) {
  for (const { meal } of rows) {
    const entry = meal && maybeSame(meal, around, notSame);
    if (entry) return { meal, entry };
  }
  return undefined;
}

export const joinsFor = ({ personId, id, agreement, canJoin }: Meal): Joins | undefined =>
  agreement && canJoin !== false ? { person: personId, visit: id, agreement } : undefined;

/** The meal that a form adds to, by what is in its address, while this phone still has it. */
export function mealAt(meals: Meal[], address: string | undefined) {
  const [personId, id] = address?.split("/") ?? [];
  return meals.find((meal) => meal.personId === personId && meal.id === id);
}
export const mealToAdd = (address: string | undefined) => mealAt(mealsNow().meals, address);

/** The names to start that form with. */
export function namesAt(meal: Meal) {
  const { sharers, me } = aroundNow();
  return groupAt(meal, sharers).people.flatMap(({ id, name }) => {
    if (id === me) return [];
    const sharer = sharers.find((one) => one.id === id);
    if (sharer) return [nameOnPhone(sharer)];
    // That name is someone else in this diary, and would show them the visit.
    return name === "Someone" || sharerCalled(name, sharers) ? [] : [name];
  });
}

/**
 * Everyone who sees a visit because it is part of this meal. Undefined when it is part of none. Another
 * phone may have joined it, so until the server answers this says that they see it.
 */
export function useAtMeal(joins: Joins | undefined) {
  const { meals } = useMeals();
  const me = useProfile()?.id;
  const [hasHeard, setHasHeard] = useState(false);
  const isAsking = me !== undefined && joins !== undefined && !hasHeard;
  useEffect(() => {
    // Without signal, it goes on saying so.
    if (isAsking)
      refreshMeals().then(
        () => setHasHeard(true),
        () => undefined,
      );
  }, [isAsking]);
  const meal = meals.find(
    (one) =>
      one.personId === joins?.person && one.id === joins.visit && one.agreement === joins.agreement,
  );
  if (meal) return [meal.personId, ...meal.guests.map(({ id }) => id)];
  return isAsking ? [joins.person] : undefined;
}
