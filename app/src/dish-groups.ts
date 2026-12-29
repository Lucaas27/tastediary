import { foodCalled, foodsOf, isDishKind, isFood, singles } from "./food-kinds";
import { plainName } from "./names";
import { type Food, foods } from "./squares";

// Which dishes count as the same one, to find your best of it: a latte and a flat white are both coffee,
// and "Black garlic ramen" is a ramen. A narrower choice, such as "Flat white", is only that.

/**
 * A group of dishes: "coffee", a kind of food such as "ramen", or the words of a dish as `singles` has them,
 * such as "flat white". It is kept in accounts, so never change what one means.
 */
export type DishGroup = string;

const coffee = "coffee";
/** The server takes nothing longer. */
const longest = 60;

const split = (words: string) =>
  words.split(",").map((one) => singles(one).filter((word) => word !== ""));
/** Any of these makes it a coffee. */
const coffees = split(
  "coffee,latte,flat white,cappuccino,espresso,americano,macchiato,mocha,cortado,ristretto,long black,piccolo,cold brew,filter,pour over,v60,aeropress,lungo,doppio,cafe au lait,frappuccino",
);
/** And any of these makes it something else: a chai latte, a coffee cake or an espresso martini. */
const others = split(
  "chai,matcha,hojicha,turmeric,rooibos,ube,tea,cake,cheesecake,cupcake,gateau,martini,brownie,biscuit,biscotti,cookie,muffin,donut,doughnut,eclair,tiramisu,mousse,ice cream,gelato,milkshake,bun,roll,tart,truffle,panna cotta,creme brulee,porridge,steak,fish,water",
);
const drinks = split("tea,wine,beer,cider,cocktail,martini");

const has = (all: string[], some: string[]) =>
  some.length > 0 && all.some((_, at) => some.every((word, index) => all[at + index] === word));

// The same dishes come back for every visit of a big diary.
const known = new Map<string, { words: string[]; groups: DishGroup[] }>();
function about(dish: string) {
  let found = known.get(dish);
  if (!found) {
    const words = singles(dish);
    const isCoffee =
      coffees.some((one) => has(words, one)) && !others.some((one) => has(words, one));
    // "English breakfast tea" is no breakfast.
    const kinds = drinks.some((one) => has(words, one))
      ? []
      : foodsOf(dish).filter((food) => isDishKind(food));
    found = { words, groups: isCoffee ? [coffee, ...kinds] : kinds };
    if (known.size > 20_000) known.clear();
    known.set(dish, found);
  }
  return found;
}

/** Whether it holds dishes with other names. */
export const isWide = (group: DishGroup) =>
  group === coffee || (isFood(group) && isDishKind(group));

/** Whether this dish is one of the group. */
export function isInGroup(dish: string, group: DishGroup) {
  const { words, groups } = about(dish);
  return isWide(group) ? groups.includes(group) : has(words, group.split(" "));
}

/** What someone picked or typed, as a group: "Coffees" is all coffee, and "Flat white" only that. */
export function groupCalled(text: string): DishGroup | undefined {
  const words = singles(text);
  // Whole words, or the dish itself wouldn't be in it.
  while (words.join(" ").length > longest) words.pop();
  const name = words.join(" ");
  if (!name) return undefined;
  if (name === coffee) return coffee;
  const food = foodCalled(text) ?? shortNames.get(name);
  return food && isDishKind(food) ? food : name;
}

/** The widest group a dish belongs to, which is what the app offers by itself. */
export const widestGroup = (dish: string): DishGroup | undefined =>
  about(dish).groups[0] ?? groupCalled(dish);

/** Nobody looks for their best of these. */
const dull = new Set(
  split(
    "water,tap water,still water,sparkling water,coke,diet coke,coke zero,pepsi,bread,ketchup",
  ).map((words) => words.join(" ")),
);
export const isWorthFinding = (group: DishGroup) => !dull.has(group);

/** One and several, where the name of the kind is neither. */
const named: Partial<Record<Food, [one: string, many: string]>> = {
  breakfast: ["breakfast", "breakfast"],
  burgers: ["burger", "burgers"],
  desserts: ["dessert", "desserts"],
  kebabs: ["kebab", "kebabs"],
  ramen: ["ramen", "ramen"],
  sandwiches: ["sandwich", "sandwiches"],
};
const shortNames = new Map(
  Object.entries(named).map(([food, [one]]) => [one, food as Food] as const),
);

/** In a sentence: "ramen", "burger", "flat white". `dishes` say how you write one that isn't a kind. */
export function groupName(group: DishGroup, dishes: Iterable<string> = []): string {
  if (isWide(group)) return wideName(group)[0];
  for (const dish of dishes) if (about(dish).words.join(" ") === group) return plainName(dish);
  return group;
}
/** As in "each time you have burgers". */
export const groupNames = (group: DishGroup, dishes: Iterable<string> = []) =>
  isWide(group) ? wideName(group)[1] : groupName(group, dishes);

function wideName(group: DishGroup): [one: string, many: string] {
  if (!isFood(group)) return [group, group];
  const label = foods[group].toLowerCase();
  return named[group] ?? [label, label];
}
