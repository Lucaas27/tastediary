import { plainWords } from "./phone-match";
import type { Kind, PlaceInfo } from "./places";
import { type Food, foods } from "./squares";

// Kinds of food, such as Indian or ramen: which one a place, a dish or some words are about, and how to
// say them in a sentence. The kinds themselves come with the place files, from `squares.ts`.

/** What someone can pick: a kind of place, or a kind of food. */
export type Fancy = { kind: Kind } | { food: Food };

export const isFood = (id: unknown): id is Food =>
  typeof id === "string" && Object.hasOwn(foods, id);

export const isSameFancy = (a: Fancy | undefined, b: Fancy | undefined) =>
  a === b || (a !== undefined && b !== undefined && keyOf(a) === keyOf(b));
export const keyOf = (fancy: Fancy) =>
  "food" in fancy ? `food ${fancy.food}` : `kind ${fancy.kind}`;
export const labelOf = (fancy: Fancy): string => ("food" in fancy ? foods[fancy.food] : fancy.kind);

/** What says that a dish or a place is of this kind. One of each is enough: "tacos" is "taco" here. */
const words: Partial<Record<Food, string>> = {
  african: "african,ethiopian,eritrean,nigerian,ghanaian,jollof,injera",
  bangladeshi: "bangladeshi",
  barbecue: "barbecue,bbq,smokehouse,brisket",
  brazilian: "brazilian,churrasco",
  breakfast: "breakfast,brunch,full english",
  british: "british,roast dinner,sunday roast,pie and mash,bangers and mash",
  burgers: "burger,cheeseburger,hamburger",
  caribbean: "caribbean,jamaican,jerk chicken,jerk pork",
  chicken: "fried chicken,chicken wing,chicken shop,peri peri,piri piri,rotisserie",
  chinese:
    "chinese,cantonese,sichuan,szechuan,dim sum,chow mein,peking duck,crispy duck,char siu,mapo tofu",
  desserts: "dessert,waffle,crepe",
  fish_and_chips: "fish and chip,chippy,chippie,fish bar,fish supper",
  french: "french",
  greek: "greek,souvlaki,gyro,gyros,moussaka",
  ice_cream: "ice cream,gelato,gelateria",
  indian:
    "indian,balti,tandoori,tikka,biryani,masala,dosa,vindaloo,jalfrezi,korma,rogan josh,bhaji,bhuna,naan,daal,dal,dhal,paneer,thali,curry house",
  italian:
    "italian,pasta,risotto,lasagne,lasagna,trattoria,osteria,ristorante,carbonara,gnocchi,spaghetti,ravioli,tagliatelle",
  japanese:
    "japanese,katsu,udon,tempura,izakaya,yakitori,donburi,teppanyaki,okonomiyaki,katsu curry",
  kebabs: "kebab,doner,shish",
  korean: "korean,bibimbap,bulgogi,kimchi,tteokbokki",
  lebanese: "lebanese",
  mediterranean: "mediterranean",
  mexican: "mexican,taco,burrito,quesadilla,enchilada,fajita,nacho,taqueria",
  middle_eastern: "middle eastern,persian,iranian,falafel,shawarma",
  nepalese: "nepalese,nepali,momo",
  pakistani: "pakistani,karahi,nihari",
  pizza: "pizza,pizzeria,calzone",
  portuguese: "portuguese,pastel de nata,bacalhau",
  ramen: "ramen,tonkotsu",
  sandwiches: "sandwich,toastie,bagel,panini",
  seafood: "seafood,oyster,lobster",
  spanish: "spanish,paella",
  sri_lankan: "sri lankan,kottu",
  steak: "steak,steakhouse,sirloin,ribeye,rib eye",
  sushi: "sushi,sashimi,nigiri",
  tapas: "tapas,patatas bravas,pintxo",
  thai: "thai,pad thai,tom yum,massaman,som tam,green curry,red curry,thai curry",
  turkish: "turkish,pide,lahmacun,iskender",
  vegan: "vegan",
  vegetarian: "vegetarian,veggie",
  vietnamese: "vietnamese,pho,banh mi,bun cha,summer roll",
};
/** These say so only when nothing else does: a Thai curry isn't Indian. */
const weak: Partial<Record<Food, string>> = { indian: "curry" };

const single = (word: string) =>
  word.length < 4 || /(?:ss|us|is)$/.test(word)
    ? word
    : word
        .replace(/ies$/, "y")
        .replace(/(sh|ch|x)es$/, "$1")
        .replace(/s$/, "");
/** The words as `plainWords` has them, one of each: "tacos" is "taco". */
export const singles = (text: string) => plainWords(text).split(" ").filter(Boolean).map(single);
const lookup = (all: Partial<Record<Food, string>>) =>
  new Map(
    Object.entries(all).flatMap(([food, some = ""]) =>
      some.split(",").map((one) => [singles(one).join(" "), food as Food] as const),
    ),
  );
const strong = lookup(words);
const weaker = lookup(weak);
/** Clear when someone asks for it, but not on a menu, where noodles come from anywhere. */
const said = lookup({ ramen: "noodle" });
const byLabel = new Map(
  Object.entries(foods).map(([id, label]) => [singles(label).join(" "), id as Food] as const),
);
const longest = 3;

/** The kind with this name, as in "indian" or "fish and chips". Not one that a dish only belongs to. */
export const foodCalled = (text: string): Food | undefined => byLabel.get(singles(text).join(" "));

export type FoodNamed = { food: Food; at: number; count: number };

function find(all: string[], names: Map<string, Food>): FoodNamed[] {
  const found: FoodNamed[] = [];
  for (let at = 0; at < all.length; at += 1) {
    for (let count = Math.min(longest, all.length - at); count > 0; count -= 1) {
      const food = names.get(all.slice(at, at + count).join(" "));
      if (!food) continue;
      found.push({ food, at, count });
      at += count - 1;
      break;
    }
  }
  return found;
}

/** Where in some words a kind of food is named, in order. The words are counted as `plainWords` has them. */
export function foodsIn(text: string): FoodNamed[] {
  const all = singles(text);
  const found = find(all, strong);
  return found.length > 0 ? found : find(all, weaker);
}

/** For what someone says or picks, where "Chicken" alone means that kind too. */
export function foodsSaid(text: string): FoodNamed[] {
  const found = foodsIn(text);
  if (found.length > 0) return found;
  const all = singles(text);
  const labels = find(all, byLabel);
  return labels.length > 0 ? labels : find(all, said);
}

// The same dishes come back for every visit of a big diary.
const known = new Map<string, Food[]>();
/** The kinds of food that a dish or the name of a place is clearly about. */
export function foodsOf(name: string): Food[] {
  let found = known.get(name);
  if (!found) {
    found = [...new Set(foodsIn(name).map(({ food }) => food))];
    if (known.size > 20_000) known.clear();
    known.set(name, found);
  }
  return found;
}

/** What the place files say, by Overture's ID, and otherwise what its name says. */
export const foodAt = (
  { overtureId, name }: PlaceInfo,
  inFiles: Map<string, Food>,
): Food | undefined => (overtureId && inFiles.get(overtureId)) || foodsOf(name)[0];

/** Dishes rather than cuisines, so "ramen" and not "Ramen food". */
const dishes = new Set<Food>([
  "barbecue",
  "breakfast",
  "burgers",
  "chicken",
  "desserts",
  "fish_and_chips",
  "ice_cream",
  "kebabs",
  "pizza",
  "ramen",
  "sandwiches",
  "seafood",
  "steak",
  "sushi",
  "tapas",
]);
const kindNames: Record<Kind, string> = {
  Coffee: "coffee",
  Restaurant: "restaurants",
  "Pub or bar": "pubs and bars",
  Bakery: "bakeries",
  "Sweets and desserts": "sweets and desserts",
  Drinks: "juice and bubble tea",
  Takeaway: "takeaways",
};

/** Whether it is a dish, which a place with that name may not have served, and not a cuisine. */
export const isDishKind = (food: Food) => dishes.has(food);

/** As in "You like Indian food". */
export function likedWords(fancy: Fancy): string {
  if ("kind" in fancy) return kindNames[fancy.kind];
  const label = foods[fancy.food];
  return dishes.has(fancy.food) ? label.toLowerCase() : `${label} food`;
}

/** The kinds that people expect to find under a wider one. A place has only its narrowest. */
const wider: Partial<Record<Food, Food>> = {
  ramen: "japanese",
  sushi: "japanese",
  tapas: "spanish",
  vegan: "vegetarian",
};
export const widerThan = (food: Food) => wider[food];
/** Whether a place with this food is one of the kind that someone picked, likes or never eats. */
export const isIn = (food: Food, picked: Food) => food === picked || wider[food] === picked;

/**
 * What such a place is about, for the rules on what someone never eats. Only where nearly all of it is
 * that: a burger place has something else too, and so does every cuisine.
 */
const centre: Partial<Record<Food, string>> = {
  barbecue: "barbecue meat",
  chicken: "chicken",
  fish_and_chips: "fish",
  ice_cream: "ice cream",
  kebabs: "kebab",
  pizza: "pizza",
  sandwiches: "sandwich, bread",
  seafood: "seafood, fish, shellfish",
  steak: "steak",
  sushi: "sushi, fish",
};
export const centreOf = (fancy: Fancy): string | undefined =>
  "food" in fancy ? centre[fancy.food] : fancy.kind === "Bakery" ? "bread" : undefined;
