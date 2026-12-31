import type { Position, Tidied } from "./types.ts";
import { words } from "./words.ts";

// An accent on a Latin or Greek letter, or a mark on no letter at all, as many emoji have. In other
// alphabets a mark makes another letter: "パ" isn't "ハ".
const looseMark = /\p{M}(?<=[\p{Script=Latin}\p{Script=Greek}]\p{M}+)|\p{M}(?<!\p{L}\p{M}+)/gu;

/** "The Café & Bar" and "cafe and bar" are the same name. Nothing is left of one that is only signs. */
export const plainName = (name: string) =>
  name
    .normalize("NFD")
    .replace(looseMark, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim()
    .replace(/^the (?=.)/, "")
    .replace(/^and(?: and)*$/, "");

/** The plain name without "Ltd" and the like. */
export const coreName = (name: string, language: string) => {
  const plain = plainName(name);
  const company = words[language]?.company;
  return company ? plain.replace(company, "") : plain;
};

/** A word that says which one it is, unlike "pizza", "house" and the short ones. */
export function isTelling(word: string, language: string) {
  const list = words[language];
  return word.length > 3 && !list?.food.test(word) && !list?.trade.test(word);
}

/** Whether the address of its website has its name, or a word of it that says which one it is. */
export function isNamedIn({ name, website }: Tidied, language: string) {
  const site = URL.parse(website ?? "")?.hostname.replaceAll("-", "") ?? "";
  const plain = plainName(name);
  const telling = plain.split(" ").filter((word) => isTelling(word, language));
  return [plain.replaceAll(" ", ""), ...telling].some(
    (word) => word.length > 3 && site.includes(word),
  );
}

/** How many pairs of letters two names share, from 0 to 1. A slip changes only a few. */
export function likenessOf(one: string, other: string) {
  const pairsOf = (name: string) => {
    const letters = [...name.replaceAll(" ", "")];
    return new Set(letters.slice(1).map((letter, index) => letters[index]! + letter));
  };
  const [pairs, others] = [pairsOf(one), pairsOf(other)];
  const shared = [...pairs].filter((pair) => others.has(pair)).length;
  return shared ? (2 * shared) / (pairs.size + others.size) : 0;
}

/**
 * Whether two entries have one name, or one has the other's with its street or town added. It takes the
 * street and town from both, because one of them often lacks half of its address.
 */
export function isSameName(a: Tidied, b: Tidied, language: string) {
  const [one, other] = [coreName(a.name, language), coreName(b.name, language)];
  // Names of only signs all come out empty, so they say nothing.
  if (!one || !other) return false;
  if (one === other) return true;
  const [short, long] = one.length < other.length ? [one, other] : [other, one];
  if (!long.startsWith(`${short} `)) return false;
  const added = shortStreet(long.slice(short.length + 1).replace(/^the (?=.)/, ""));
  // "Mill" and "Mill Street" are two names, and so are "Example Pizza" and "Example Pizza 2".
  if (/\d/.test(added) || streetTypes.has(added)) return false;
  // On Dragon Road, "Golden Dragon" still isn't "Golden". "Golden Dragon Road" does name the road.
  const list = words[language];
  if (!typeAtEnd.test(added) && (list?.food.test(added) || list?.trade.test(added))) return false;
  return [a, b].some(({ address }) =>
    partsOf(address).some((part) => {
      const { rest } = readPart(part);
      return added === rest || added === rest.replace(typeAtEnd, "");
    }),
  );
}

const shortened = new Map([
  ["street", "st"],
  ["road", "rd"],
  ["lane", "ln"],
  ["avenue", "ave"],
  ["drive", "dr"],
  ["square", "sq"],
  ["place", "pl"],
]);
const streetTypes = new Set(shortened.values());
const typeAtEnd = new RegExp(` (?:${[...streetTypes].join("|")})$`);

const shortStreet = (plain: string) =>
  plain
    .split(" ")
    .map((word) => shortened.get(word) ?? word)
    .join(" ");

// "12-14", "12 & 14" and "12 and 14". A slash can also stand between a flat and its door.
const between = /(\d[a-z]?)\s*(?:[-–—&+]|\band\b)\s*(?=\d)/g;
const unitAtStart =
  /^(?:units?|shops?|kiosk|stall|flat|suite)\s+(?:no\.?\s*)?([a-z]?\d+[a-z]?(?:-\d+[a-z]?)*|[a-z])(?![\p{L}\p{N}])[\s/:-]*/u;
const numbersAtStart = /^(\d+[a-z]?(?:[-/ ]\d+[a-z]?)*) (?=\p{L}{2})/u;
const postcodeAtEnd = / [a-z]{1,2}\d[a-z\d]? ?\d[a-z]{2}$/;

const partsOf = (address: string) =>
  address.toLowerCase().replace(/['’]/g, "").replace(between, "$1-").split(",");

/** One part of an address: its unit, its number, and the street, town or building that is left. */
function readPart(text: string) {
  const part = text.trim();
  const [unitText = "", unit] = unitAtStart.exec(part) ?? [];
  const afterUnit = part.slice(unitText.length);
  const [numberText = "", numbers] = numbersAtStart.exec(afterUnit) ?? [];
  const rest = plainName(afterUnit.slice(numberText.length)).replace(postcodeAtEnd, "");
  return {
    unit,
    numbers: numbers?.replace(/[/ ]/g, "-"),
    mayBeFlat: /[/ ]/.test(numbers ?? ""),
    rest: shortStreet(rest),
  };
}

type DoorOf = {
  numbers: string;
  street: string;
  unit?: string;
  /** Written as "3/12", which can be flat 3 at number 12 instead of two numbers. */
  mayBeFlat?: true;
};

/** The number, street and unit in an address, each written in one way. Undefined without a number. */
export function doorOf(street: string): DoorOf | undefined {
  const parts = partsOf(street).map(readPart);
  const door = parts.find(({ numbers }) => numbers);
  const unit = parts.find((part) => part.unit)?.unit;
  return (
    door && {
      numbers: door.numbers!,
      street: door.rest,
      ...(unit && { unit }),
      ...(door.mayBeFlat && { mayBeFlat: true }),
    }
  );
}

const unitWords =
  "unit|shop|kiosk|stall|stand|flat|suite|room|arch|arche|pod|pitch|bay|block|building|hall|zone|platform|floor|level|terminal|gate";
// "Hall Rd" is a street, and "the shops at" says nothing.
const notUnits = "(?!(?:st|rd|ln|la|dr|sq|pl|av|ct|cl|at|by|in|is|no|of|on|to)(?![\\p{L}\\p{N}]))";
const oneUnit = [
  // The letters before a number: "g.12", "su 3" and "n 7", but in "unit a 12 mill st" the 12 is the door.
  String.raw`(?:[a-z]{1,3}[.-]|[a-z]{2,3} |[a-z] (?=\d+[a-z]?\s*$))?`,
  // "3", "su3" and "12ab".
  String.raw`[a-z]{0,3}\d+[a-z]{0,2}\d*`,
  // "3-4", "1-a" and "1 a".
  String.raw`(?:[-/.][a-z]{0,3}\d+[a-z]{0,2}|[-/. ][a-z](?![\p{L}\p{N}]))*`,
].join("");
// The word and its number can touch, as in "unit3" and "unit #3", but a letter stands apart.
const unitAnywhere = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(${unitWords})s?(?:[\s:#.-]+(?:no\.?[\s#]*)?|(?=\d))${notUnits}(${oneUnit}|[a-z]{1,2})(?![\p{L}\p{N}])`,
  "gu",
);
/** The others are all a "unit". */
const unitKinds = new Map([
  ["block", "block"],
  ["building", "block"],
  ["hall", "hall"],
  ["zone", "zone"],
  ["platform", "platform"],
  ["floor", "floor"],
  ["level", "floor"],
  ["terminal", "terminal"],
  ["gate", "gate"],
]);

const floors = new Map([
  ["lower ground", "lg"],
  ["upper ground", "ug"],
  ["ground", "g"],
  ["basement", "b"],
  ["mezzanine", "m"],
  ["lower", "lower"],
  ["upper", "upper"],
  ["top", "top"],
  ...["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"].map(
    (word, index) => [word, String(index + 1)] as const,
  ),
]);
const oneFloor = String.raw`(?:${[...floors.keys()].join("|")}|\d+(?:st|nd|rd|th))`;
const floorWords = new RegExp(oneFloor, "g");
/** "Ground and 1st floor" too. A basement or mezzanine needs no "floor" after it. */
const floorsAnywhere = new RegExp(
  String.raw`\b(?:${oneFloor}(?:(?: floor)?\s*(?:and|&|\+|/|-)\s*${oneFloor})*\s+(?:floors?|levels?|mall)|basement|mezzanine)\b`,
  "g",
);

/**
 * Every unit, floor, platform and the like, anywhere in an address, by its kind. `doorOf` sees only the plain
 * ones, which is enough to look up a door. This is for telling two places at one door apart.
 */
export function unitsOf(address: string): Map<string, Set<string>> {
  const units = new Map<string, Set<string>>();
  const add = (kind: string, value: string) =>
    units.set(kind, (units.get(kind) ?? new Set()).add(value));
  for (const part of partsOf(address)) {
    const text = part.replace(postcodeAtEnd, "");
    for (const [, word, value] of text.matchAll(unitAnywhere)) {
      const tidy = value!
        .replace(/^([a-z]+)[ .-]/, "$1")
        .replace(/(\d)[-/. ](?=[a-z]$)/, "$1")
        .replace(/(?<!\d)0+(?=\d)/g, "");
      const kind = unitKinds.get(word!) ?? "unit";
      add(kind, kind === "floor" && tidy === "0" ? "g" : tidy);
    }
    for (const [some] of text.matchAll(floorsAnywhere)) {
      for (const [word] of some.matchAll(floorWords)) {
        add("floor", floors.get(word) ?? String(Number.parseInt(word, 10)));
      }
    }
  }
  return units;
}

/** Close enough over a few kilometres. */
export function metresBetween(a: Position, b: Position) {
  const metresPerDegree = 111_195;
  const squeeze = Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(
    (a.latitude - b.latitude) * metresPerDegree,
    (a.longitude - b.longitude) * metresPerDegree * squeeze,
  );
}
