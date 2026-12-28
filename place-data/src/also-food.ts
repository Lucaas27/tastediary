import { metresBetween, plainName } from "./same-place.ts";
import type { OverturePlace } from "./place.ts";

// Overture files some takeaways and cake shops outside food and drink. These are the narrowest
// categories to add. `custom_cakes_shop` stays out on purpose: many are people who bake at home, and
// a pin could show where they live. So only the last category counts, not the ones above it.
export const alsoFood = ["pizza_delivery_service", "food_delivery_service", "patisserie_cake_shop"];

/** Whether Overture calls it food and drink, or one of the few categories we add. */
export const isWanted = (categories: string[]) =>
  categories[0] === "food_and_drink" || isAdded(categories);

const isAdded = (categories: string[]) => alsoFood.includes(categories.at(-1) ?? "");

// What a place in each category must say to be let in. Checked by reading 200 random names of each on
// 28 December 2026: docs/place-data.md has the counts.
const letIn: Record<string, (name: string) => boolean> = {
  pizza_delivery_service: () => true,
  // Nearly half are parcel shops, and most of the rest that name no food sell milk, vegetable boxes or
  // diet meals. So the name has to say what they cook.
  food_delivery_service: (name) =>
    /pizz|kebab|grill|chicken|\bfish|chip|curr(y|ies)|spic(e|y)|indian|tandoori|balti|masala|tikka|burger|take ?away|noodle|sushi|\bthai\b|chinese|\bwok|peri|biryani|karahi|bbq|barbecue|dragon|cantonese|peking|oriental|bengal|\braj\b|jerk|caribbean|taco|burrito|wings|fried|don?ner|doner|shawarma|pasta|ramen|domino|papa john|restaurant|diner/.test(
      name,
    ),
  // Too many of the others are people who bake at home, as in `custom_cakes_shop`. These chains are shops.
  patisserie_cake_shop: (name) =>
    /^(cake box|cooplands|greggs|greenhalghs|warrens bakery|wenzels|nafees bakers|waterfields|poundbakery)\b/.test(
      name,
    ),
};

/** Something else whatever the rest of the name says. */
const junk =
  /\b(post office|delivery office|parcel ?shop|parcels?|lockers?|haulage|cleaning|cleaners?|group)\b/;

/**
 * Drops what isn't clearly a shop or takeaway from the categories we add, and what we have already under the same name and
 * spot. Overture's own food and drink stays as it is: "The Old Post Office" is a pub there.
 */
export function withoutJunk(places: OverturePlace[]) {
  const seen = new Map<string, OverturePlace[]>();
  const note = (place: OverturePlace) => {
    const name = plainName(place.name);
    const others = seen.get(name);
    if (others) others.push(place);
    else seen.set(name, [place]);
  };
  const wanted = places.filter(({ categories }) => isWanted(categories));
  for (const place of wanted) if (!isAdded(place.categories)) note(place);
  return wanted.filter((place) => {
    if (!isAdded(place.categories)) return true;
    const name = plainName(place.name);
    if (junk.test(name) || !letIn[place.categories.at(-1)!]?.(name)) return false;
    const others = seen.get(name) ?? [];
    if (others.some((other) => metresBetween(place, other) <= 100)) return false;
    note(place);
    return true;
  });
}
