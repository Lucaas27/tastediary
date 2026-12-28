import { useMemo, useSyncExternalStore } from "react";
import { AccountProblem, readAccount } from "./account";
import { type DishRating, ratings } from "./dish-ratings";
import type { Group } from "./list-places";
import { ask, keep, type Member, recall, subscribe } from "./lists";
import { isRecord, isVisit, isPlace, type SavedPlace, type SavedVisit } from "./records";
import {
  isStillShared,
  type KeptMeals,
  mealsPath,
  nameOnPhone,
  readSharing,
  refreshSharing,
  type Sharer,
  sharesMeals,
  tidyMeals,
  useSharing,
  withoutGuests,
} from "./sharing";

// The meals that others tagged you in. The server decides which you may see, and this file is the only one
// that asks. The phone keeps the last answer, to read without signal. They aren't in your diary.

/** What those at a meal see of a visit. It never has a price. */
export type Seen = Pick<SavedVisit, "visitedOn" | "score" | "dishes" | "photos" | "note"> & {
  dishRatings: DishRating[];
};
/** How it was for one person at a meal: a visit in their own diary. */
export type Part = { personId: string; id: string; visit: Seen };
type Table = {
  /** Everyone tagged who can be named, you too. Not whose visit it is. */
  guests: Pick<Member, "id" | "name" | "photo">[];
  /** How many more were there. */
  others: number;
  /** What other people added to it. */
  parts: Part[];
};
/** Someone else's visit, as those who were there see it. */
export type Meal = {
  /** Whose visit it is. */
  personId: string;
  /** The key that you both had when it came. See `isStillShared`. */
  agreement?: string | null;
  id: string;
  place: Omit<SavedPlace, "id" | "createdAt">;
  visit: Seen;
  /** False when it is part of a meal that you can't see. Missing from an answer kept by an older app. */
  canJoin?: boolean;
} & Table;
/** Who was at one of your own visits. The visit is in your diary. */
export type MyMeal = { id: string } & Table;
type Kept = KeptMeals<Meal, MyMeal>;
const none: Kept = { meals: [] };
const readMeals = () => recall<Kept>(mealsPath) ?? none;

type RawVisit = { personId: string; id: string; body: unknown };
type RawTable = {
  guests: { id: string; name: string | null; photo: string | null }[];
  others: number;
  parts: RawVisit[];
};

/** Someone else's phone wrote what is in here, so it is checked like anything from outside. */
function readVisit({ body, ...raw }: RawVisit) {
  if (!isRecord(body) || !isRecord(body.place)) return undefined;
  // The server leaves these out, and the checks for a diary expect them.
  const place = { ...body.place, id: "shared", createdAt: "shared" };
  const visit = {
    ...body,
    id: raw.id,
    placeId: "shared",
    people: [],
    createdAt: "shared",
    // A newer version of the app may have more ratings. Only those are left out.
    dishRatings: (Array.isArray(body.dishRatings) ? body.dishRatings : []).filter(
      (one) => isRecord(one) && ratings.some((rating) => rating === one.rating),
    ),
  };
  if (!isPlace(place) || !isVisit(visit)) return undefined;
  const { id: _, createdAt: __, ...shared } = place;
  const { visitedOn, score, dishes, dishRatings, photos, note } = visit;
  const seen: Seen = { visitedOn, score, dishes, dishRatings, photos, note };
  return { personId: raw.personId, id: raw.id, place: shared, visit: seen };
}
const tableFrom = ({ guests, others, parts }: RawTable): Table => ({
  guests: guests.map((one) => ({ ...one, name: one.name ?? "Someone" })),
  others,
  parts: parts.flatMap((one) => {
    const read = readVisit(one);
    return read ? [{ personId: read.personId, id: read.id, visit: read.visit }] : [];
  }),
});
type RawMeal = RawVisit & RawTable & { canJoin?: boolean };
function mealFrom({ guests, others, parts, canJoin, ...raw }: RawMeal): Meal[] {
  const read = readVisit(raw);
  return read ? [{ ...read, canJoin, ...tableFrom({ guests, others, parts }) }] : [];
}

// Counts every question and every meal that was taken away, in order. An answer to an older question than the
// last thing that counted comes too late: it would bring back what is gone.
let asked = 0;
let settled = 0;

async function everyPage<T>(path: string, afterOf: (last: T) => string) {
  const all: T[] = [];
  for (let after = ""; ;) {
    const page = (await ask("GET", `${path}${after}`)) as { meals: T[]; more: boolean };
    all.push(...page.meals);
    const last = page.meals.at(-1);
    if (!page.more || !last) return all;
    after = `?${afterOf(last)}`;
  }
}

/** Asks who still shares, and then for their meals and who was at yours. */
export async function refreshMeals() {
  const mine = ++asked;
  await refreshSharing();
  const { people } = readSharing();
  const isSharing = people.some(sharesMeals);
  const [meals, own] = isSharing
    ? await Promise.all([
        everyPage<RawMeal>(
          mealsPath,
          ({ personId, id }) =>
            `person=${encodeURIComponent(personId)}&after=${encodeURIComponent(id)}`,
        ),
        everyPage<{ id: string } & RawTable>(
          `${mealsPath}/mine`,
          ({ id }) => `after=${encodeURIComponent(id)}`,
        ),
      ])
    : [[], []];
  if (mine < settled) return;
  settled = mine;
  const withKey = meals.flatMap(mealFrom).map((meal) => ({
    ...meal,
    agreement: people.find(({ id }) => id === meal.personId)?.agreement,
  }));
  keep(mealsPath, {
    meals: withKey,
    mine: own.map(({ id, ...table }) => ({ id, ...tableFrom(table) })),
    asOf: Math.floor(Date.now() / 1000),
  } satisfies Kept);
  // Someone may have stopped while this was on its way.
  tidyMeals();
}

function change(next: <T extends Table>(all: T[]) => T[], isGone: (meal: Meal) => boolean) {
  settled = ++asked;
  const kept = readMeals();
  keep(mealsPath, {
    ...kept,
    meals: next(kept.meals.filter((meal) => !isGone(meal))),
    mine: next(kept.mine ?? []),
  } satisfies Kept);
}

type Which = Pick<Part, "personId" | "id">;
export const isSame = (one: Which, other: Which) =>
  one.personId === other.personId && one.id === other.id;

/** Takes one off this phone, once the server no longer gives it. It may be part of another. */
export const forgetMeal = (which: Which) =>
  change(
    (all) =>
      all.map((one) => ({
        ...one,
        parts: (one.parts ?? []).filter((part) => !isSame(part, which)),
      })),
    (one) => isSame(one, which),
  );

/** Takes someone who was blocked out of the meals on this phone, as the server did with its own. */
export const hideFromMeals = (personId: string) =>
  change(
    (all) => all.map((one) => withoutGuests(one, (id) => id === personId)),
    (one) => one.personId === personId,
  );

/** They weren't there. It goes for good, with what others added to it. */
export async function sayNotThere(meal: Pick<Meal, "personId" | "id" | "parts">) {
  const { personId, id } = meal;
  try {
    await ask(
      "PUT",
      `${mealsPath}/${encodeURIComponent(personId)}/${encodeURIComponent(id)}/not-there`,
    );
  } catch (error) {
    // Its author took it back first.
    if (!(error instanceof AccountProblem && error.reason === "no_meal")) throw error;
  }
  for (const one of [meal, ...meal.parts]) forgetMeal(one);
}

const sharedNow = ({ meals, mine = [], asOf }: Kept, people: Sharer[]) => ({
  // One kept by an older app has no parts.
  meals: meals
    .filter((meal) => isStillShared(meal, people))
    .map((meal) => (meal.parts ? meal : { ...meal, parts: [] })),
  mine,
  asOf,
});
export type MealsHere = ReturnType<typeof sharedNow>;
/** The same, once. */
export const mealsNow = () => sharedNow(readMeals(), readSharing().people);

/** The meals this phone has from people who share theirs with you now, and when it last heard. */
export function useMeals() {
  const kept = useSyncExternalStore(subscribe, readMeals);
  const { people } = useSharing();
  return useMemo(() => sharedNow(kept, people), [kept, people]);
}

/** Who was there, whose visit it is first, for the parts of a screen that name people. */
export function groupAt(
  { personId, guests }: Pick<Meal, "personId" | "guests">,
  sharers: Sharer[],
  asOf?: number,
): Group {
  const profile = readAccount()?.profile;
  const me = profile?.id;
  const author = personId === me ? profile : sharers.find(({ id }) => id === personId);
  const named = [
    { id: personId, name: author?.name ?? "Someone", photo: author?.photo ?? null },
    ...guests.filter(({ id }) => id === me),
    ...guests.filter(({ id }) => id !== me),
  ];
  return {
    listId: "",
    isMeal: true,
    me,
    asOf,
    people: named.map((one) => {
      const sharer = sharers.find(({ id }) => id === one.id);
      return { ...one, name: sharer ? nameOnPhone(sharer) : one.name, joined: true };
    }),
  };
}
