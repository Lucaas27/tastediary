import type { Food, PlaceRow, Position, Replaced } from "../../app/src/squares.ts";
import { packLinks, type Links } from "../../app/src/link-format.ts";
import type { CleanPlace } from "./clean-list.ts";

/** A food or drink place as Overture describes it. */
export type OverturePlace = {
  id: string;
  name: string;
  /** From the widest category to the narrowest, such as food_and_drink, casual_eatery, bakery. */
  categories: string[];
  street: string | null;
  town: string | null;
  postcode: string | null;
  longitude: number;
  latitude: number;
  confidence: number;
  websites: (string | null)[] | null;
  socials: (string | null)[] | null;
};

const kindOf: Record<string, string> = {
  non_alcoholic_beverage_venue: "Coffee",
  cafe: "Coffee",
  smoothie_juice_bar: "Drinks",
  bubble_tea_shop: "Drinks",
  alcoholic_beverage_venue: "Pub or bar",
  gastropub: "Pub or bar",
  bakery: "Bakery",
  bagel_shop: "Bakery",
  patisserie_cake_shop: "Bakery",
  dessert_shop: "Sweets and desserts",
  candy_store: "Sweets and desserts",
  // Under desserts, but sold where bread and cakes are.
  cupcake_shop: "Bakery",
  pie_shop: "Bakery",
  fast_food_restaurant: "Takeaway",
  fish_and_chips_restaurant: "Takeaway",
  doner_kebab_restaurant: "Takeaway",
  sandwich_shop: "Takeaway",
  delicatessen: "Takeaway",
  food_truck_stand: "Takeaway",
  food_court: "Takeaway",
  food_delivery_service: "Takeaway",
};
const anythingElse = "Restaurant";

export const kinds = [...new Set([...Object.values(kindOf), anythingElse])];

/**
 * A kind that versions of the app before 2027 don't know, and the old one that a row says in its place.
 * Those versions would show an unknown kind as "Restaurant".
 *
 * The app keeps the same pairs in `app/src/exact-kind.ts`. `test/place.test.ts` compares the two.
 */
export const oldKindOf: Record<string, string> = {
  "Sweets and desserts": "Bakery",
  Drinks: "Coffee",
};

/** The narrowest category we know decides. People can change it in the app. */
export function toKind(categories: string[]) {
  const known = categories.findLast((category) => Object.hasOwn(kindOf, category));
  return known ? kindOf[known]! : anythingElse;
}

// Overture's names for them. A narrower category counts too: a dim sum restaurant is Chinese.
// Vague ones are left out, such as "asian_restaurant". So is "american_restaurant", because many
// of those are really chicken shops or Chinese takeaways.
const foodOf: Record<string, Food | "none"> = {
  african_restaurant: "african",
  bangladeshi_restaurant: "bangladeshi",
  barbecue_restaurant: "barbecue",
  brazilian_restaurant: "brazilian",
  breakfast_and_brunch_restaurant: "breakfast",
  british_restaurant: "british",
  scottish_restaurant: "british",
  welsh_restaurant: "british",
  burger_restaurant: "burgers",
  caribbean_restaurant: "caribbean",
  chicken_restaurant: "chicken",
  chicken_wings_restaurant: "chicken",
  rotisserie_chicken_restaurant: "chicken",
  chinese_restaurant: "chinese",
  dessert_shop: "desserts",
  // Under desserts, but most of the UK's sell savoury ones.
  pie_shop: "none",
  fish_and_chips_restaurant: "fish_and_chips",
  french_restaurant: "french",
  greek_restaurant: "greek",
  ice_cream_shop: "ice_cream",
  gelato_shop: "ice_cream",
  frozen_yogurt_shop: "ice_cream",
  indian_restaurant: "indian",
  italian_restaurant: "italian",
  japanese_restaurant: "japanese",
  doner_kebab_restaurant: "kebabs",
  korean_restaurant: "korean",
  lebanese_restaurant: "lebanese",
  mediterranean_restaurant: "mediterranean",
  mexican_restaurant: "mexican",
  taco_restaurant: "mexican",
  texmex_restaurant: "mexican",
  middle_eastern_restaurant: "middle_eastern",
  nepalese_restaurant: "nepalese",
  pakistani_restaurant: "pakistani",
  pizza_restaurant: "pizza",
  pizza_delivery_service: "pizza",
  portuguese_restaurant: "portuguese",
  ramen_restaurant: "ramen",
  sandwich_shop: "sandwiches",
  seafood_restaurant: "seafood",
  spanish_restaurant: "spanish",
  sri_lankan_restaurant: "sri_lankan",
  steakhouse: "steak",
  sushi_restaurant: "sushi",
  tapas_bar: "tapas",
  thai_restaurant: "thai",
  turkish_restaurant: "turkish",
  vegan_restaurant: "vegan",
  vegetarian_restaurant: "vegetarian",
  vietnamese_restaurant: "vietnamese",
};

export const foodCategories = Object.keys(foodOf);

/** The kind of food, or nothing when Overture only says something vague. */
export function toFood(categories: string[]): Food | undefined {
  const known = categories.findLast((category) => Object.hasOwn(foodOf, category));
  const food = known && foodOf[known];
  return food && food !== "none" ? food : undefined;
}

const tidy = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

const capitalised = (text: string) =>
  text
    .toLowerCase()
    .replace(/(^|[^\p{L}'’\d])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());

/** Nearly a fifth of the addresses are in capitals, in whole or in part. */
const calm = (text: string) =>
  text === text.toUpperCase() ? capitalised(text) : text.replace(/\p{Lu}{4,}/gu, capitalised);

/** The street and town. The postcode stands in when there is no street. */
export function toAddress({ street, town, postcode }: OverturePlace) {
  // Some arrive wrapped in quote marks.
  const first = calm(tidy((street ?? "").replaceAll('"', "")));
  const second = calm(tidy(town));
  if (!first) return [second, tidy(postcode).toUpperCase()].filter(Boolean).join(", ");
  return !second || saysTown(first, second) ? first : `${first}, ${second}`;
}

const postcodeAtEnd = /,?\s+[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}$/;

/** As its own part or at the end. "Bath Road" isn't the town of Bath, nor "Canterbury" Bury. */
function saysTown(street: string, town: string) {
  const wanted = town.toLowerCase();
  const written = street.toLowerCase().replace(postcodeAtEnd, "");
  return written.endsWith(` ${wanted}`) || written.split(/,\s*/).includes(wanted);
}

const round = (value: number, places: number) => Number(value.toFixed(places));

export const toRow = (place: OverturePlace, links: Links = {}): PlaceRow =>
  rowOf(
    {
      ...place,
      kind: toKind(place.categories),
      food: toFood(place.categories),
      address: toAddress(place),
    },
    links,
  );

/** The row of a place from a clean list. Search only has one score, which is below that of any shown place. */
export const cleanRow = (place: CleanPlace, links: Links): PlaceRow =>
  rowOf(
    { ...place, confidence: place.answer === "search" ? 0.4 : place.sure },
    links,
    place.replaces.map(({ id, ...position }) => [id, ...rounded(position)]),
  );

/** Five decimal places is about a metre. */
const rounded = ({ longitude, latitude }: Position) =>
  [round(longitude, 5), round(latitude, 5)] as const;

type Described = Position & {
  id: string;
  name: string;
  /** The exact one. */
  kind: string;
  food?: Food;
  address: string;
  confidence: number;
};

/** Values at the end are left out when there are none, and `null` in the middle. */
function rowOf(place: Described, links: Links, replaces: Replaced[] = []): PlaceRow {
  const { id, name, kind, food, address, confidence } = place;
  const oldKind = oldKindOf[kind];
  const row: PlaceRow = [
    id,
    tidy(name),
    oldKind ?? kind,
    address,
    ...rounded(place),
    round(confidence, 2),
  ];
  const old = replaces.length > 0 ? replaces : undefined;
  const extras = [food, oldKind && kind, packLinks(links), old] as const;
  const last = extras.findLastIndex(Boolean);
  for (const extra of extras.slice(0, last + 1)) (row as unknown[]).push(extra ?? null);
  return row;
}

/** The kind to count a row as, rather than the one older versions of the app see. */
export const exactKind = (row: PlaceRow) => row[8] ?? row[2];
