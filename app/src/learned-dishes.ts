import { readAccount } from "./account";
import { foodsOf } from "./food-kinds";
import { isFoodWord } from "./food-words";
import { neverFinder } from "./never";
import { plainWords, similar, soundOf } from "./phone-match";
import { isListOf, isRecord } from "./records";
import { forgetSetting, readSetting, saveSetting } from "./settings";
import type { Said } from "./voice";
import { isVoiceOn } from "./voice-choice";

// What voice made of a dish, and what someone changed it to: "Bheri" is "Bhindi". Only the two names,
// and only on this phone. They are used after the AI's answer, so nothing that is sent ever holds one.
// Nothing here writes a name to the log.

export type Learned = {
  heard: string;
  meant: string;
  /** They saved it unchanged since, so it isn't marked to check any more. */
  isSure: boolean;
};
/** A dish that voice put on the form. */
export type Filled = {
  /** What the AI called it. */
  heard: string;
  /** What the form said, which is something else when that was learned. */
  name: string;
  /** What was on the form already. */
  before: string[];
};

const most = 200;
/** How many of them dictation expects. It takes 100 names in all. */
const mostExpected = 20;
/** Less than half the same is another dish. Measured on about 100 made-up ones, spoken and misheard. */
const alikeEnough = 0.5;
/** From here on, names are clearly the same. Below it, there has to be more to go by. */
const clearlyAlike = 0.7;

const same = (a: string, b: string) => plainWords(a) === plainWords(b);
const has = (names: string[], name: string) => names.some((one) => same(one, name));

/** How much of the letters is the same, from 0 to 1. Some names are spelled closer than they sound. */
function spelledAlike(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (const [at, letter] of [...a].entries()) {
    const next = [at + 1];
    for (const [index, other] of [...b].entries()) {
      next.push(
        Math.min(row[index + 1]! + 1, next[index]! + 1, row[index]! + (letter === other ? 0 : 1)),
      );
    }
    row = next;
  }
  return 1 - row.at(-1)! / Math.max(a.length, b.length);
}

/** The words of a name that the other one doesn't have, because "lamb bhuna" isn't "chicken bhuna". */
function onlyIn(name: string, other: string) {
  const words = plainWords(other).split(" ");
  return plainWords(name)
    .split(" ")
    .filter((word) => word && !words.includes(word));
}

/** From 0 to 1. */
function likeness(a: string, b: string) {
  const [one, two] = [onlyIn(a, b).join(" "), onlyIn(b, a).join(" ")];
  // "Biryani" and "lamb biryani" are the same dish, told better.
  if (!one || !two) return 0;
  const [sound, other] = [soundOf(one), soundOf(two)];
  const best = Math.max(
    similar(sound, other),
    spelledAlike(one.replaceAll(" ", ""), two.replaceAll(" ", "")),
  );
  return best >= clearlyAlike || (best >= alikeEnough && sound[0] === other[0]) ? best : 0;
}

/** Every food and drink that the rules for what someone never eats know. */
const isOnMenus = neverFinder([
  ...["meat", "seafood", "dairy", "egg", "honey", "nut", "mushroom", "gluten", "alcohol", "chilli"],
  ...["aubergine", "courgette", "coriander", "soya"],
]);
/** Dishes and drinks that none of the other lists has. Add to it freely. */
const moreDishes = new Set(
  (
    "ale apple arancini artichoke baguette balti banana bao basil bean beer beetroot bhindi birria " +
    "biscuit bread brie brioche broccoli brownie bruschetta bun burrata butter cabbage caesar cake calamari " +
    "cannoli cappuccino caramel carrot cauliflower celery ceviche chai champagne cheesecake cherry chickpea " +
    "chorizo churros chutney cider clam cocktail coffee coleslaw cookie corn couscous cream crisp " +
    "croissant croquette crumble cucumber custard date doughnut donut dosa duck dumpling edamame espresso " +
    "falafel feta fig flapjack focaccia fries fritter fruit gin ginger grape gravy guacamole gyoza halloumi " +
    "hash hummus idli jam jelly juice kale ketchup kidney kimchi kiwi kofta lassi latte leek lemon " +
    "lemonade lettuce lime macaroni mango margarita margherita martini mash mayo meatball melon milk milkshake " +
    "mimosa mint miso mocha moussaka mousse muffin mussel mustard naan negroni oat orange oyster pakora pancetta " +
    "parmesan parsnip pastry pavlova pea peach pear pecan pepperoni pickle pineapple pint pistachio plum poppadom " +
    "porridge prosciutto pudding pumpkin quiche rabbit radish raita raspberry rhubarb ribs rocket rose roti rum " +
    "saag salami salsa samosa sangria satay sauce scallop scampi schnitzel scone sesame shakshuka skewer sorbet " +
    "sourdough spinach spritz sprout squash americano bakewell bellini bhatura bhuna bourbon burek cava chaat chapati " +
    "chapatti chips coke cola cordial cortado daiquiri dhansak dhokla fanta gazpacho goulash granola gulab " +
    "horchata jamun jalebi kedgeree kombucha kulfi lager laksa lemonade macchiato madeira matcha merlot " +
    "mocktail mojito nougat pakoda papad paratha pepsi perry pilsner pimms pitta port prosecco puri rendang rioja " +
    "riesling roulade shandy sherry shiraz smoothie soda sprite stout stroganoff strudel tango toffee tonic " +
    "uttapam vada water watermelon strawberry sundae syrup tabbouleh tagine tapas tart tartare tea " +
    "tempura tiramisu tofu tortilla trifle truffle tzatziki udon veal vodka waffle walnut whisky wine yoghurt yogurt"
  ).split(" "),
);
const isFood = (word: string) =>
  isFoodWord(word) ||
  foodsOf(word).length > 0 ||
  isOnMenus(word) !== undefined ||
  moreDishes.has(word) ||
  moreDishes.has(word.replace(/e?s$/, "")) ||
  moreDishes.has(word.replace(/s$/, ""));

/** Whether someone could well have had what was heard, so that it must stay as it is. */
function isRealDish(heard: string, meant: string, had: string[]) {
  const words = onlyIn(heard, meant);
  if (has(had, heard) || words.every(isFood)) return true;
  // "Dale lager" that became "burger" is no slip of the ear, though nobody knows "Dale".
  return likeness(heard, meant) < clearlyAlike && words.some(isFood);
}

/**
 * What the names that voice filled in teach, once the visit is saved. `had` is every dish in the diary.
 * A dish that is gone counts as changed only when exactly one that is new could be it.
 */
export function learnFrom(
  now: Learned[],
  filled: Filled[],
  saved: string[],
  had: string[],
): Learned[] {
  const gone = filled.filter(
    ({ heard, name }, index) =>
      !has(saved, name) && filled.findIndex((one) => same(one.heard, heard)) === index,
  );
  const added = saved.filter((name) => !filled.some((one) => same(one.name, name)));
  const could = gone.flatMap(({ heard, name, before }) =>
    added
      .filter((one) => !has(before, one) && (likeness(heard, one) || likeness(name, one)))
      .map((meant) => ({ heard, meant })),
  );
  const isClear = (pair: (typeof could)[number]) =>
    could.filter((one) => same(one.heard, pair.heard) || same(one.meant, pair.meant)).length === 1;
  const learned = could
    .filter((pair) => isClear(pair) && !isRealDish(pair.heard, pair.meant, had))
    .map((pair) => ({ ...pair, isSure: false }));

  const kept = now
    // They had what was heard after all, which also undoes one that was wrong.
    .filter(({ heard }) => !has(saved, heard) && !learned.some((one) => same(one.heard, heard)))
    .map((one) => {
      const isUsed = filled.some(
        ({ heard, name }) => same(heard, one.heard) && same(name, one.meant),
      );
      return isUsed && has(saved, one.meant) ? { ...one, isSure: true } : one;
    });
  return [...kept, ...learned].slice(-most);
}

/** Puts right what was learned. Each name is looked up once, so one never leads to another. */
export function withLearned(
  dishes: Said["dishes"],
  learned: Learned[],
  had: string[],
): Said["dishes"] {
  const taken = dishes.map(({ name }) => name);
  return dishes.map((dish) => {
    const known = learned.find(({ heard }) => same(heard, dish.name));
    // When both were said, they are two dishes.
    if (!known || has(taken, known.meant) || has(had, dish.name)) return dish;
    taken.push(known.meant);
    return { ...dish, name: known.meant, heard: dish.name, check: !known.isSure };
  });
}

export const dishesHad = (saved: { name: string; visits?: { dishes: string[] }[] }[]) =>
  saved.flatMap(({ visits = [] }) => visits.flatMap(({ dishes }) => dishes));

const isLearned = (value: unknown): value is Learned =>
  isRecord(value) &&
  typeof value.heard === "string" &&
  typeof value.meant === "string" &&
  typeof value.isSure === "boolean";

/** Only what the person who is signed in taught it. */
export function readLearned(): Learned[] {
  const person = readAccount()?.profile.id;
  const text = readSetting("learned-dishes");
  if (!person || !text) return [];
  try {
    const kept: unknown = JSON.parse(text);
    if (isRecord(kept) && kept.person === person && isListOf(kept.dishes, isLearned)) {
      return kept.dishes;
    }
  } catch {
    // The error would quote what it couldn't read.
    console.error("What was learned about dishes can't be read");
  }
  // Someone else's, or broken.
  forgetSetting("learned-dishes");
  return [];
}

/** What dictation should expect first, the newest first. */
export const learnedNames = () =>
  readLearned()
    .map(({ meant }) => meant)
    .reverse()
    .slice(0, mostExpected);

/** After a visit is saved. The visit matters more, so this never throws. */
export function learnFromVisit(filled: Filled[], saved: string[], had: string[]) {
  try {
    const person = readAccount()?.profile.id;
    if (!person || !isVoiceOn()) return;
    const now = readLearned();
    if (now.length === 0 && filled.length === 0) return;
    const dishes = learnFrom(now, filled, saved, had);
    if (dishes.length > 0) saveSetting("learned-dishes", JSON.stringify({ person, dishes }));
    else forgetSetting("learned-dishes");
  } catch {
    console.error("What was changed on a visit couldn't be learned");
  }
}
