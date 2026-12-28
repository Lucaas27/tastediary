import { without, type Filter, type Question } from "./diary-question";
import { latestRating } from "./dish-ratings";
import { foodsOf, isDishKind, isIn, singles } from "./food-kinds";
import { sameName } from "./names";
import { everyNameOf } from "./people";
import { plainWords } from "./phone-match";
import type { Entry } from "./places";
import type { Sharer } from "./sharing";
import { metresBetween } from "./uk-places";

// Finds the visits that answer a question about the diary, and adds them up. `ask-words.ts` says it.

type Of<Type extends Filter["type"]> = Extract<Filter, { type: Type }>;
type Food = Of<"food">;

const dishFits = ({ words, food }: Food, dish: string) => {
  const own = singles(dish);
  return (
    words.every((spellings) => spellings.some((word) => own.includes(word))) ||
    (food !== undefined && foodsOf(dish).some((one) => isIn(one, food)))
  );
};
/** A place called "Ramen Corner" says so only for a visit that doesn't list what was eaten. */
const placeFits = ({ food }: Food, { place, visit }: Entry) =>
  food !== undefined &&
  (!isDishKind(food) || visit.dishes.length === 0) &&
  foodsOf(place.name).some((one) => isIn(one, food));

const dishesRated = (entry: Entry, { rating }: Of<"rating">, foods: Food[]) =>
  entry.visit.dishRatings
    .filter((one) => one.rating === rating && latestRating(entry.place, one.dish) === rating)
    .map(({ dish }) => dish)
    .filter((dish) => foods.every((food) => dishFits(food, dish) || placeFits(food, entry)));

/** The words of an address, for a place without a pin. */
const isAt = (address: string | undefined, town: string) =>
  ` ${plainWords(address ?? "")} `.includes(` ${plainWords(town)} `);

function fits(filter: Filter, entry: Entry, all: Filter[]): boolean {
  const { visit, place } = entry;
  switch (filter.type) {
    case "food":
      return visit.dishes.some((dish) => dishFits(filter, dish)) || placeFits(filter, entry);
    case "kind":
      return place.kind === filter.kind;
    case "place":
      return filter.ids.includes(place.id);
    case "person":
      return visit.people.some((name) => filter.names.some((one) => sameName(one, name)));
    case "town":
      return place.position
        ? filter.areas.some(
            ({ position, reach }) => metresBetween(place.position!, position) <= reach,
          )
        : filter.areas.some(({ name }) => isAt(place.address, name));
    case "dates":
      return visit.visitedOn >= filter.from && visit.visitedOn <= filter.to;
    case "score":
      return visit.score >= filter.least && visit.score <= filter.most;
    case "rating":
      // "The ramen I loved" is one dish, not a visit with ramen and something else that was loved.
      return (
        dishesRated(
          entry,
          filter,
          all.filter((one) => one.type === "food"),
        ).length > 0
      );
    case "latest":
      return true;
  }
}

/** The visits that fit, the newest first, as the diary has them. */
export function visitsFor(filters: Filter[], entries: Entry[]) {
  const found = entries.filter((entry) => filters.every((filter) => fits(filter, entry, filters)));
  return filters.some(({ type }) => type === "latest") ? found.slice(0, 1) : found;
}

/** Visits that fit all but one thing that was asked for. */
export type Close = { left: Filter; rest: Filter[]; entries: Entry[] };

export type Answer = {
  /** The one that answers it first. */
  entries: Entry[];
  /** How many different places those are. */
  places: number;
  /** Of the visits with a price. Prices are all in pounds, one for each visit, and kept in pence. */
  spent: { pence: number; visits: number; unpriced: number };
  /** The average, to one decimal place. */
  score?: number;
  /** The dishes that were loved, or not to have again, the latest first. */
  rated: string[];
  /** Visits to places that may be in that town, but say nowhere where they are. */
  unplaced: number;
  /** What comes closest, when nothing fits. */
  close: Close[];
  /** Visits whose note mentions a dish that no visit lists, when nothing fits. */
  inNotes: Entry[];
};

/** More than this many ways to be close is no help. */
const mostClose = 2;

/** `sharers` can have several names, and a question about one of them is about all of them. */
export function answerTo(
  { filters: asked, first, asks }: Question,
  entries: Entry[],
  sharers: Sharer[] = [],
): Answer {
  const filters = asked.map((filter) =>
    filter.type === "person" ? { ...filter, names: everyNameOf(filter.names, sharers) } : filter,
  );
  const found = visitsFor(filters, entries);
  const isBest = asks === "visits" && first === "best";
  // Sorting keeps the newest first between equals.
  const ordered = isBest ? [...found].sort((a, b) => b.visit.score - a.visit.score) : found;
  const priced = found.flatMap(({ visit: { pricePence } }) => pricePence ?? []);
  const scores = found.map(({ visit }) => visit.score);
  const rating = filters.find((one) => one.type === "rating");
  const foods = filters.filter((one) => one.type === "food");
  const dishes = rating ? found.flatMap((entry) => dishesRated(entry, rating, foods)) : [];
  const elsewhere = filters.filter(({ type }) => type !== "town" && type !== "latest");
  const isNone = found.length === 0;
  return {
    entries: ordered,
    places: new Set(found.map(({ place }) => place)).size,
    spent: {
      pence: priced.reduce((sum, pence) => sum + pence, 0),
      visits: priced.length,
      unpriced: found.length - priced.length,
    },
    ...(scores.length > 0 && {
      score: Math.round((scores.reduce((sum, one) => sum + one, 0) / scores.length) * 10) / 10,
    }),
    rated: dishes.filter((dish, at) => dishes.findIndex((one) => sameName(one, dish)) === at),
    unplaced: filters.some(({ type }) => type === "town")
      ? visitsFor(elsewhere, entries).filter(({ place }) => !place.position && !place.address)
          .length
      : 0,
    close: isNone
      ? filters
          .map((left) => {
            const rest = filters.filter((one) => one !== left);
            return { left, rest, entries: rest.length > 0 ? visitsFor(rest, entries) : [] };
          })
          .filter((one) => one.entries.length > 0)
          .sort((a, b) => a.entries.length - b.entries.length)
          .slice(0, mostClose)
      : [],
    inNotes:
      isNone && foods.length > 0
        ? visitsFor(
            filters.filter(({ type }) => type !== "food"),
            entries,
          ).filter(({ visit }) =>
            foods.every(({ words }) =>
              words.every((spellings) =>
                spellings.some((word) => singles(visit.note ?? "").includes(word)),
              ),
            ),
          )
        : [],
  };
}

/** The question without what stood in the way of the closest visits. */
export const closer = (question: Question, { left }: Close) => without(question, left);
