import { foods } from "./taste-foods";

// Tells where one food ends and the next begins, in words said in one breath: "crispy pork chicken wings"
// is two, and "chicken noodle soup" is one. Only from words it knows, and in doubt it is one.

/** One of it, spelled for comparing only. */
function single(word: string) {
  const text = word.toLowerCase();
  if (text.length > 4) {
    if (text.endsWith("ies")) return text.replace(/ies$/, "i");
    if (/(?:o|sh|ch|ss|x)es$/.test(text)) return text.slice(0, -2);
  }
  return (/(?:ss|us)$/.test(text) ? text : text.replace(/s$/, "")).replace(/y$/, "i");
}
const singles = (text: string) => text.trim().split(/\s+/).map(single).join(" ");

/** The foods to pick from, by what people call them: "crispy" is one of them, and so is "Thai". */
const choices = new Map(
  Object.values(foods)
    .flat()
    .flatMap((food) =>
      [food, food.replace(/ (?:food|things)$/, "")].map((name) => [singles(name), food] as const),
    ),
);

/** What a word can do in the name of a dish. */
type Role =
  /** "Crispy". Something follows. */
  | "how"
  /** "Thai", "vegetarian". */
  | "style"
  /** The meat or fish of a dish. */
  | "main"
  /** "Tuna", which "fish" may follow. */
  | "fish"
  | "steak"
  /** "Meat", "dairy": a whole group, seldom part of a longer name. */
  | "group"
  /** "Garlic". */
  | "with"
  /** "Wings": of the animal before it. */
  | "cut"
  /** "Pie", "noodles": takes whatever is before it. */
  | "form"
  /** "Pizza": a dish by itself. */
  | "dish"
  /** A dish, and a taste: "curry chicken". */
  | "curry"
  | "food"
  /** "Things". */
  | "vague";
const words: Record<Role, string> = {
  how: "baked,barbecue,barbecued,battered,bbq,breaded,cheesy,creamy,crispy,crunchy,deep fried,fresh,fried,grilled,homemade,hot,jerk,juicy,light,pan fried,pickled,pulled,raw,rich,roast,roasted,salt and pepper,salted,salty,slow cooked,smoked,smoky,sour,spiced,spicy,steamed,sticky,stir fried,sweet,sweet and sour,tandoori,tender,very",
  style:
    "american,caribbean,chinese,french,greek,indian,italian,japanese,korean,lebanese,mexican,moroccan,spanish,thai,turkish,vegan,vegetarian,veggie,vietnamese",
  main: "beef,chicken,crab,duck,fish,goat,lamb,lobster,octopus,pork,prawn,squid,turkey,venison",
  fish: "cod,haddock,mackerel,salmon,sea bass,trout,tuna",
  steak: "steak",
  group: "alcohol,dairy,gluten,meat,seafood,shellfish",
  with: "aubergine,avocado,bacon,bean,blue cheese,cheese,chilli,chocolate,coconut,coriander,egg,garlic,ham,honey,lentil,liver,mushroom,nut,olive,onion,peanut,pepper,potato,sausage,tofu,tomato,vegetable",
  cut: "belly,breast,brisket,chop,drumstick,fillet,goujon,leg,loin,mince,nugget,rib,shank,shoulder,strip,thigh,wing",
  form: "burger,chip,dumpling,kebab,noodle,omelette,pancake,pie,rice,roll,salad,sandwich,soup,stew,taco,toast,wrap",
  dish: "biryani,fish and chips,fried chicken,lasagna,lasagne,mac and cheese,paella,pasta,pho,pizza,ramen,risotto,roast dinner,sushi",
  curry: "curry",
  food: "food",
  vague: "bit,stuff,thing",
};
const roles = new Map(
  Object.entries(words).flatMap(([role, all]) =>
    all.split(",").map((word) => [singles(word), role as Role] as const),
  ),
);
/** Whether a single word is a food, or a way to make one. */
export const isFoodWord = (word: string) => roles.has(singles(word));
/** Real dishes that would be cut in two. */
const wholes = new Set(["curry ramen", "curry fried rice"].map(singles));

type Word = { text: string; role: Role; isMany: boolean };

/** Undefined when one word isn't known. */
function wordsIn(text: string): Word[] | undefined {
  const all = text.trim().split(/\s+/);
  const found: Word[] = [];
  for (let at = 0; at < all.length;) {
    // The longest name first.
    const said = [3, 2, 1]
      .map((count) => all.slice(at, at + count))
      .find((some) => roles.has(singles(some.join(" "))));
    if (!said) return undefined;
    const name = said.join(" ");
    found.push({ text: name, role: roles.get(singles(name))!, isMany: /[^su]s$/i.test(name) });
    at += said.length;
  }
  return found;
}

const isOne = (role: Role | undefined, ...some: Role[]) =>
  role !== undefined && some.includes(role);
/** "Chicken", "tuna steak" and "chicken wings". Not "chicken curry", which can have more in it. */
const isOnlyMeat = ([first, second, ...more]: Word[]) =>
  isOne(first?.role, "main", "fish") &&
  (!second || (more.length === 0 && isOne(second.role, "cut", "steak")));

/** Whether a food ends with this word. `next` is all of the one after it. */
function endsHere({ role, isMany, text }: Word, next: Word[]): boolean {
  const [first] = next;
  if (!first || role === "how" || isOne(first.role, "food", "vague")) return false;
  if (role === "style") return first.role === "style";
  // "Olives", and "Thai food": nothing goes on from there.
  if (isMany || isOne(role, "food", "vague")) return true;
  // "Crispy things" and "Thai food" never belong to what is before them.
  if (next.some((one) => isOne(one.role, "food", "vague"))) return true;
  const isSameFish = role === "fish" && single(first.text) === "fish";
  switch (role) {
    case "dish":
      return first.role === "form"
        ? /^(?:burgers|kebabs|tacos|dumplings|pancakes)$/i.test(first.text) &&
            singles(text) !== "fried chicken"
        : first.role !== "cut";
    case "curry":
      return isOne(first.role, "dish", "style", "how");
    case "main":
    case "fish":
    case "steak":
    case "cut":
      if (first.role === "group") return role !== "cut" && single(first.text) !== "meat";
      // "Chicken smoked salmon", and not "chicken fried rice".
      return !isSameFish && isOnlyMeat(next.slice(next.findIndex((one) => one.role !== "how")));
    case "group":
      return isOnlyMeat(next) || isOne(first.role, "with", "group");
    case "with":
      return first.role === "group" && single(first.text) !== "seafood";
    default:
      return false;
  }
}

/** As it is among the choices, if it is one of them. Undefined when it isn't a food after all. */
function nameOf(part: Word[]): string | undefined {
  const textOf = (some: Word[]) => some.map((word) => word.text).join(" ");
  const said = part.at(-1)?.role === "vague" ? part.slice(0, -1) : part;
  const choice = choices.get(singles(textOf(said)));
  if (choice || said.length === 0) return choice;
  switch (said.at(-1)!.role) {
    case "style":
      return `${textOf(said)} food`;
    case "how":
      return said.length < part.length ? `${textOf(said)} things` : undefined;
    case "food":
      return said.length > 1 ? textOf(said) : undefined;
    default:
      return textOf(said);
  }
}

/** The foods in some words. Undefined unless every word is known. */
export function foodsKnown(text: string): string[] | undefined {
  const said = wordsIn(text);
  if (!said || wholes.has(singles(text))) return said && [text];
  const parts: Word[][] = [];
  for (const word of said.reverse()) {
    const [next] = parts;
    if (next && !endsHere(word, next)) next.unshift(word);
    else parts.unshift([word]);
  }
  const names = parts.map(nameOf);
  return names.every((name) => name !== undefined) ? names : undefined;
}
