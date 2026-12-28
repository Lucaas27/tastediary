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
} from "./sharing";

// The meals that others tagged you in. The server decides which you may see, and this file is the only one
// that asks. The phone keeps the last answer, to read without signal. They aren't in your diary.

/** Someone else's visit, as those who were there see it. It never has a price. */
export type Meal = {
  /** Whose visit it is. */
  personId: string;
  /** The key that you both had when it came. See `isStillShared`. */
  agreement?: string | null;
  id: string;
  place: Omit<SavedPlace, "id" | "createdAt">;
  visit: Pick<SavedVisit, "visitedOn" | "score" | "dishes" | "photos" | "note"> & {
    dishRatings: DishRating[];
  };
  /** Everyone tagged who can be named, you too. Not whose visit it is. */
  guests: Pick<Member, "id" | "name" | "photo">[];
  /** How many more were there. */
  others: number;
};
type Kept = KeptMeals<Meal>;
const none: Kept = { meals: [] };
const readMeals = () => recall<Kept>(mealsPath) ?? none;

type RawMeal = {
  personId: string;
  id: string;
  body: unknown;
  guests: { id: string; name: string | null; photo: string | null }[];
  others: number;
};

/** Someone else's phone wrote what is in here, so it is checked like anything from outside. */
function mealFrom({ body, guests, ...raw }: RawMeal): Meal[] {
  if (!isRecord(body) || !isRecord(body.place)) return [];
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
  if (!isPlace(place) || !isVisit(visit)) return [];
  const { id: _, createdAt: __, ...shared } = place;
  const { visitedOn, score, dishes, dishRatings, photos, note } = visit;
  return [
    {
      personId: raw.personId,
      id: raw.id,
      place: shared,
      visit: { visitedOn, score, dishes, dishRatings, photos, note },
      guests: guests.map((one) => ({ ...one, name: one.name ?? "Someone" })),
      others: raw.others,
    },
  ];
}

// Counts every question and every meal that was taken away, in order. An answer to an older question than the
// last thing that counted comes too late: it would bring back what is gone.
let asked = 0;
let settled = 0;

/** Asks who still shares, and then for their meals. */
export async function refreshMeals() {
  const mine = ++asked;
  await refreshSharing();
  const { people } = readSharing();
  const meals: Meal[] = [];
  for (let after = ""; people.some(sharesMeals);) {
    const page = (await ask("GET", `${mealsPath}${after}`)) as { meals: RawMeal[]; more: boolean };
    meals.push(...page.meals.flatMap(mealFrom));
    const last = page.meals.at(-1);
    if (!page.more || !last) break;
    after = `?person=${encodeURIComponent(last.personId)}&after=${encodeURIComponent(last.id)}`;
  }
  if (mine < settled) return;
  settled = mine;
  const withKey = meals.map((meal) => ({
    ...meal,
    agreement: people.find(({ id }) => id === meal.personId)?.agreement,
  }));
  keep(mealsPath, { meals: withKey, asOf: Math.floor(Date.now() / 1000) } satisfies Kept);
  // Someone may have stopped while this was on its way.
  tidyMeals();
}

function change(next: (meals: Meal[]) => Meal[]) {
  settled = ++asked;
  const kept = readMeals();
  keep(mealsPath, { ...kept, meals: next(kept.meals) } satisfies Kept);
}

/** Takes one off this phone, once the server no longer gives it. */
export const forgetMeal = ({ personId, id }: Pick<Meal, "personId" | "id">) =>
  change((meals) => meals.filter((one) => one.personId !== personId || one.id !== id));

/** Takes someone who was blocked out of the meals on this phone, as the server did with its own. */
export const hideFromMeals = (personId: string) =>
  change((meals) =>
    meals
      .filter((one) => one.personId !== personId)
      .map((one) => {
        const guests = one.guests.filter(({ id }) => id !== personId);
        // They were still there.
        return { ...one, guests, others: one.others + one.guests.length - guests.length };
      }),
  );

/** They weren't there. It goes for good. */
export async function sayNotThere(meal: Pick<Meal, "personId" | "id">) {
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
  forgetMeal(meal);
}

/** The meals this phone has from people who share theirs with you now, and when it last heard. */
export function useMeals() {
  const { meals, asOf } = useSyncExternalStore(subscribe, readMeals);
  const { people } = useSharing();
  return useMemo(
    () => ({ meals: meals.filter((meal) => isStillShared(meal, people)), asOf }),
    [meals, asOf, people],
  );
}

/** Who was there, whose visit it is first, for the parts of a screen that name people. */
export function groupAt({ personId, guests }: Meal, sharers: Sharer[], asOf?: number): Group {
  const me = readAccount()?.profile.id;
  const author = sharers.find(({ id }) => id === personId);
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
