import { isSameDish, ratingAt, type Suggestion } from "./order";
import { countOf, listed, monthName, type Place } from "./places";

// Why each dish is suggested, in words. The server only says which part of the taste a dish goes with. The phone
// says the rest, because only it knows the diary. Nothing here says more than the diary or the person did.

type Facts = { places: Place[]; here?: Place; fancies: string[] };

/** Beside a dish, "You love halal food" would say that the dish is. A menu can't promise that, nor can we. */
const isClaim = /\b(?:halal|haram|kosher)\b/i;
const names = ({ why }: Suggestion, from: Suggestion["why"][number]["from"]) =>
  why.filter((one) => one.from === from && !isClaim.test(one.name)).map(({ name }) => name);

const isNewDish = "something new";

/** Empty when there is nothing true to say, and then the dish isn't suggested. */
export function reasonFor(one: Suggestion, { places, here, fancies }: Facts) {
  const atHere = here && ratingAt(here, one.name);
  if (atHere?.rating === "loved") {
    return { isLoved: true, text: `You loved it here in ${monthName(atHere.visit.visitedOn)}.` };
  }
  const elsewhere = places
    .filter((place) => place.id !== here?.id)
    .flatMap((place) => {
      const at = ratingAt(place, one.name);
      return at?.rating === "loved" ? [{ place, day: at.visit.visitedOn }] : [];
    })
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, 2);
  if (elsewhere.length > 0 && !atHere) {
    return {
      isLoved: true,
      text: `You loved it at ${listed(elsewhere.map(({ place }) => place.name))}.`,
    };
  }

  const wasHad = places
    .flatMap(({ visits }) => visits)
    .some(({ dishes }) => dishes.some((dish) => isSameDish(dish, one.name)));
  const loves = names(one, "loves");
  const wants =
    names(one, "fancies").length > 0
      ? fancies.filter(
          (fancy) => !isClaim.test(fancy) && !(wasHad && fancy.toLowerCase() === isNewDish),
        )
      : [];
  const told = [
    loves.length > 0 && `love ${listed(loves)}`,
    wants.length > 0 && `fancy ${listed(wants)}`,
  ].filter(Boolean);
  const [dish] = names(one, "dishes");
  const [kind] = names(one, "kinds");
  const text =
    told.length > 0
      ? `You ${told.join(", and ")}.`
      : dish
        ? `You loved ${dish} before.`
        : kind
          ? `You’ve loved ${kind} before.`
          : "";
  // With an empty diary everything would be new.
  const isNew = !wasHad && places.length > 0;
  return { isLoved: false, text: text && isNew ? `New for you. ${text}` : text };
}

/**
 * Empty when there is nothing to say, and then the dish isn't named. "Not again" is only ever about this
 * place: see `dishesRated`.
 */
export function skipReason(one: Suggestion, here?: Place) {
  const [dish] = names(one, "dishes");
  if (dish && isSameDish(dish, one.name)) {
    const times = (here?.visits ?? []).filter(({ dishRatings }) =>
      dishRatings.some((rated) => rated.rating === "not-again" && isSameDish(rated.dish, dish)),
    ).length;
    const often = times < 2 ? "" : times === 2 ? " twice" : ` ${times} times`;
    return `You said “Not again”${often} here.`;
  }
  if (dish) return `You said “Not again” to ${dish} here.`;
  const [notKeen] = names(one, "notKeen");
  if (notKeen) return `You’re not keen on ${notKeen}.`;
  const [kind] = names(one, "kinds");
  return kind ? `You said “Not again” to ${kind} here.` : "";
}

/** Until then, one visit more can change everything. */
const enoughVisits = 5;
export function basisLine(place: string | undefined, visits: number) {
  const based = place ? `${place}, based on` : "Based on";
  if (visits === 0) return `${based} what you told us`;
  const line = `${based} ${countOf(visits, "visit")}`;
  return visits < enoughVisits ? `${line}. We’re still learning your taste.` : line;
}

/** Said of a dish, these would sound as if we knew how the others were made. */
const isPromise = /\b(?:halal|haram|kosher|vegan|vegetarian|veggie|pescatarian|free)\b/i;

/** `foods` has one for each dish: what they never eat that may be in it. */
export function leftOutLine(foods: string[]) {
  if (foods.length === 0) return undefined;
  const counts = new Map<string, number>();
  for (const food of foods) {
    const words = isPromise.test(food) ? "something you never eat" : food;
    counts.set(words, (counts.get(words) ?? 0) + 1);
  }
  const parts = [...counts].map(([food, count], at) =>
    at === 0
      ? `${countOf(count, "dish", "dishes")} that may have ${food}`
      : `${count} that may have ${food}`,
  );
  return `Left out: ${listed(parts)}. Menus don’t always list everything, so check with the staff.`;
}
