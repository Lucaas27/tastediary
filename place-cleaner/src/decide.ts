import { registerOf } from "./evidence.ts";
import type { Joined } from "./join.ts";
import { coreName, doorOf, isNamedIn, plainName } from "./names.ts";
import type { Answer, Decision, Evidence, Reason, Tidied } from "./types.ts";
import { words } from "./words.ts";

type One = {
  place: Joined;
  evidence: Evidence;
  /** Whether we have words for its language. Without them a name takes nothing away. */
  hasWords: boolean;
  /** Empty without words. */
  says: {
    notFood?: boolean;
    food?: boolean;
    homeKitchen?: boolean;
    company?: boolean;
    trader?: boolean;
  };
  /** Its name is in the website's address or on its pages, and we don't know it to be dead. */
  hasOwnWebsite: boolean;
  /** No category says more than "restaurant" does. */
  isOnlyWide: boolean;
};

type Rule = [answer: Answer, reason: Reason, fits: (one: One) => boolean];

const isPublic = ({ evidence }: One) => registerOf(evidence) === "public";
/** The register or a menu says so, whatever its name does. */
const servesFood = (one: One) => isPublic(one) || one.evidence.menu !== undefined;
const isCakeShop = ({ place }: One) => place.categories.at(-1) === "patisserie_cake_shop";
const works = ({ evidence }: One) => evidence.website === "works";
const isDeadOrNone = ({ evidence: { website } }: One) => website === "dead" || website === "none";
const isLow = ({ place }: One) => place.confidence < 0.6;
/** Overture gives this score to all that only Foursquare has, open or not, so it says nothing. */
const hasNoScore = ({ place }: One) => Math.abs(place.confidence - 0.77) < 1e-6;
/**
 * The register has a place that sells food, so not finding it says something if we know where to look. Without
 * a number and street we often miss it. It still proves nothing alone.
 */
const isMissed = ({ place, evidence }: One) =>
  registerOf(evidence) === "never" && doorOf(place.street) !== undefined;
/**
 * An old entry from a phone book, that the register should have. Those without a phone number were mostly added
 * by a visitor, and far more of them still exist.
 */
const isOldEntry = (one: One) =>
  one.place.sources <= 1 && hasNoScore(one) && one.place.phone !== undefined && isMissed(one);
/** What may well be someone's home, whatever else we know. */
const isBakerOrVan = ({ place }: One) =>
  ["Bakery", "Sweets and desserts"].includes(place.kind) ||
  place.categories.includes("food_truck_stand");

/** A restaurant or pub with a door on the street, matched to a home by its name alone. */
const mayBePremises = (one: One) =>
  one.evidence.isPremises === true &&
  !isBakerOrVan(one) &&
  one.place.confidence >= 0.8 &&
  doorOf(one.place.street) !== undefined;

/**
 * The first that fits decides. Removing needs proof, and without it a doubtful place stays in the search. The
 * exception is a possible home, because a pin could show where someone lives.
 */
const rules: Rule[] = [
  ["removed", "overture-closed", ({ place }) => place.status === "permanently_closed"],
  ["removed", "website-closed", ({ evidence }) => evidence.saysClosed],
  ["removed", "left-register", (one) => registerOf(one.evidence) === "lost" && isDeadOrNone(one)],
  [
    "removed",
    "gone-from-overture",
    (one) => one.evidence.missing >= 6 && !works(one) && !isPublic(one),
  ],
  [
    "removed",
    "maybe-home",
    (one) => one.evidence.register === "home" && !one.evidence.isChain && !mayBePremises(one),
  ],
  [
    "removed",
    "maybe-home",
    (one) =>
      (one.place.categories.includes("custom_cakes_shop") || one.says.homeKitchen === true) &&
      !isPublic(one) &&
      !one.evidence.saysShop &&
      !one.evidence.isChain,
  ],
  // Most of the others bake at home.
  [
    "removed",
    "maybe-home",
    (one) =>
      isCakeShop(one) &&
      !isLetIn(one.place) &&
      !servesFood(one) &&
      !one.evidence.saysShop &&
      !one.evidence.isChain,
  ],
  [
    "removed",
    "not-food",
    (one) =>
      one.hasWords &&
      !isLetIn(one.place) &&
      !servesFood(one) &&
      (one.says.notFood === true || isJunk(plainName(one.place.name))),
  ],
  [
    "removed",
    "not-food",
    (one) => one.says.notFood === true && !one.says.food && one.isOnlyWide && !servesFood(one),
  ],
  ["search", "closed-for-now", ({ place }) => place.status === "temporarily_closed"],
  // Never removed: two can share a door, and of 62 that we looked up, 4 were still open.
  [
    "search",
    "replaced-at-door",
    (one) =>
      one.evidence.isReplacedAtDoor &&
      one.evidence.website === "dead" &&
      one.place.confidence < 0.8,
  ],
  // Its website can be a directory's, a chain's or the new one's.
  ["search", "maybe-closed", (one) => one.evidence.isReplacedAtDoor && !one.hasOwnWebsite],
  ["search", "maybe-closed", (one) => registerOf(one.evidence) === "lost" && works(one)],
  [
    "search",
    "maybe-closed",
    (one) =>
      one.evidence.website === "dead" &&
      !isPublic(one) &&
      (isLow(one) || (one.place.confidence < 0.8 && one.place.sources <= 1 && isMissed(one))),
  ],
  // Also after six, when something still speaks for it.
  ["search", "gone-from-overture", ({ evidence }) => evidence.missing >= 2],
  // Only a name matched, and the register calls it a restaurant or pub. So it may be another one.
  ["search", "maybe-home", (one) => one.evidence.register === "home" && !one.evidence.isChain],
  // Of 50 that we looked up, 12 were ordinary shops. So this alone is no sign of a home, only a doubt.
  [
    "search",
    "maybe-home",
    (one) =>
      one.place.kind === "Bakery" &&
      registerOf(one.evidence) === "never" &&
      isDeadOrNone(one) &&
      !one.evidence.isChain,
  ],
  [
    "search",
    "one-weak-source",
    (one) =>
      one.place.sources <= 1 &&
      isLow(one) &&
      one.evidence.website === "none" &&
      !one.place.hasSocial &&
      !isPublic(one),
  ],
  ["search", "one-weak-source", (one) => isOldEntry(one) && !one.hasOwnWebsite],
  ["search", "low-score", (one) => one.place.confidence < 0.5 && !isPublic(one) && !works(one)],
  [
    "search",
    "maybe-not-food",
    (one) =>
      (one.says.company === true || one.says.notFood === true) &&
      one.isOnlyWide &&
      !servesFood(one),
  ],
  // A delivery service whose name doesn't say what it cooks. Most are takeaways, some bring milk or vegetables.
  [
    "search",
    "maybe-not-food",
    (one) => one.hasWords && !isLetIn(one.place) && !servesFood(one) && !isCakeShop(one),
  ],
  // Also with a narrow category, because Overture guesses those for a company too.
  [
    "search",
    "maybe-not-food",
    (one) =>
      (one.says.trader === true || (one.says.company === true && !one.says.food)) &&
      !servesFood(one),
  ],
  ["search", "maybe-double", ({ place }) => place.isMaybeDouble],
  // A register that wasn't read is no new evidence.
  [
    "shown",
    "good-evidence",
    (one) =>
      (isPublic(one) && (one.evidence.register === "public" || one.evidence.wasGood === true)) ||
      (works(one) && one.evidence.isAboutPlace),
  ],
  ["shown", "fine", () => true],
];

/** The answer for one place, why, and how sure the app may be of it. */
export function decide(place: Joined, evidence: Evidence, language: string): Decision {
  const name = plainName(place.name);
  const list = words[language];
  const one: One = {
    place,
    evidence,
    hasWords: list !== undefined,
    says: list
      ? {
          notFood: list.notFood.test(name),
          food: list.food.test(name),
          homeKitchen: list.homeKitchen.test(name),
          company: coreName(place.name, language) !== name,
          trader: list.trader.test(name),
        }
      : {},
    hasOwnWebsite:
      evidence.website !== "dead" && (evidence.isAboutPlace || isNamedIn(place, language)),
    isOnlyWide: place.categories.every((category) => list?.wideCategories.includes(category)),
  };
  const [answer, reason] = rules.find(([, , fits]) => fits(one))!;
  return { answer, reason, sure: sureness(answer, reason, place.confidence) };
}

/** The app leaves what is below 0.5 off the map and out of "Where should I eat?". */
function sureness(answer: Answer, reason: Reason, confidence: number) {
  if (answer === "removed") return 0;
  if (answer === "search") return 0.4;
  return Math.max(confidence, reason === "good-evidence" ? 0.9 : 0.5);
}

// Copied from `place-data/src/also-food.ts`. Overture files some takeaways and cake shops outside food and
// drink. What a place in each of those categories must say to be let in was checked by reading 200 random
// names of each on 28 December 2026: docs/place-data.md has the counts.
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

const isJunk = (plain: string) => junk.test(plain);

/**
 * Whether today's list has it. Overture's own food and drink always is. Only the last category counts, not
 * the ones above it.
 */
export function isLetIn({ name, categories }: Pick<Tidied, "name" | "categories">) {
  const narrowest = categories.at(-1) ?? "";
  if (!Object.hasOwn(letIn, narrowest)) return true;
  const plain = plainName(name);
  return !isJunk(plain) && letIn[narrowest]!(plain);
}
