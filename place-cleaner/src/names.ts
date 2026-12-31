import type { Position, Tidied } from "./types.ts";
import { words } from "./words.ts";

/** "The Café & Bar" and "cafe and bar" are the same name. Nothing is left of one that is only an emoji. */
export const plainName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the (?=.)/, "");

/** The plain name without "Ltd" and the like. */
export const coreName = (name: string, language: string) => {
  const plain = plainName(name);
  const company = words[language]?.company;
  return company ? plain.replace(company, "") : plain;
};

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
  return [a, b].some(({ address }) =>
    address.split(",").some((part) => ` ${shortStreet(plainName(part))} `.includes(` ${added} `)),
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

/** The number, street and unit in an address, each written in one way. Undefined without a number. */
export function doorOf(
  street: string,
): { numbers: string; street: string; unit?: string } | undefined {
  let unit: string | undefined;
  let door: { numbers: string; street: string } | undefined;
  for (const text of street.toLowerCase().replace(/['’]/g, "").replace(between, "$1-").split(",")) {
    let part = text.trim();
    const inUnit = unitAtStart.exec(part);
    if (inUnit) {
      unit ??= inUnit[1]!;
      part = part.slice(inUnit[0].length);
    }
    const numbers = numbersAtStart.exec(part);
    if (!numbers || door) continue;
    door = {
      numbers: numbers[1]!.replace(/[/ ]/g, "-"),
      street: shortStreet(plainName(part.slice(numbers[0].length)).replace(postcodeAtEnd, "")),
    };
  }
  return door && { ...door, ...(unit && { unit }) };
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
