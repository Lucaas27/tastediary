import { Parser } from "htmlparser2";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  coreName,
  doorOf,
  isSameName,
  isTelling,
  likenessOf,
  metresBetween,
  plainName,
} from "./names.ts";
import type { Position, Tidied } from "./types.ts";

// The Food Standards Agency's hygiene register, one file for each council. It is only evidence: no place
// comes from it. A name without an address can be a person at home, so never show or keep one.

export type Registered = {
  id: string;
  /** The council's code, which is also in the name of its file. */
  council: string;
  name: string;
  type: string;
  /** Every line of the address, with commas. */
  street: string;
  postcode: string;
  position?: Position;
  /** The register leaves out where someone lives, so an entry without an address is at a home. */
  isHome: boolean;
};

export type Register = {
  entries: Registered[];
  /** The codes of the councils that were read, and of the ones that weren't. */
  councils: string[];
  failed: string[];
  /** The council's name for each code, failed or not. */
  names: Map<string, string>;
  /** Why each failed one did. */
  reasons: Map<string, string>;
};

const spaced = (text = "") => text.replace(/\s+/g, " ").trim();

/** "m11aa" becomes "M1 1AA". */
const toPostcode = (text: string | undefined) =>
  spaced(text)
    .toUpperCase()
    .replaceAll(" ", "")
    .replace(/(?<=^[A-Z]{1,2}\d[A-Z\d]?)(?=\d[A-Z]{2}$)/, " ");

/** The entries of one council's file. It throws for one that was cut off, because each missing entry would look closed. */
export function readCouncil(xml: string): Registered[] {
  const entries: Registered[] = [];
  // Few different ones, so each is kept once.
  const kept = new Map<string, string>();
  const once = (text: string) => kept.get(text) ?? (kept.set(text, text), text);
  let fields: Record<string, string> = {};
  let text = "";
  let count: number | undefined;
  const parser = new Parser(
    {
      onopentagname(tag) {
        if (tag === "EstablishmentDetail") fields = {};
        text = "";
      },
      ontext(part) {
        text += part;
      },
      onclosetag(tag, isImplied) {
        if (isImplied) return;
        if (tag === "ItemCount") count = Number(text);
        else if (tag === "EstablishmentDetail") entries.push(toEntry(fields, once));
        // A copy, because a piece of a string keeps the whole file in memory.
        else if (wanted.has(tag)) fields[tag] = Buffer.from(text).toString();
        text = "";
      },
    },
    { xmlMode: true },
  );
  parser.end(xml);
  if (!entries.length || entries.length !== count) {
    throw new Error(`A council's file has ${entries.length} entries and says ${count}`);
  }
  return entries;
}

const lines = ["AddressLine1", "AddressLine2", "AddressLine3", "AddressLine4"];
const wanted = new Set([
  ...["FHRSID", "BusinessName", "BusinessType", "PostCode", "LocalAuthorityCode"],
  ...["Longitude", "Latitude", ...lines],
]);

function toEntry(fields: Record<string, string>, once: (text: string) => string): Registered {
  const street = lines
    .map((line) => spaced(fields[line]))
    .filter(Boolean)
    .join(", ");
  const postcode = toPostcode(fields.PostCode);
  const [longitude, latitude] = [Number(fields.Longitude), Number(fields.Latitude)];
  // Without one it is empty or 0, 0.
  const position = longitude && latitude ? { longitude, latitude } : undefined;
  return {
    id: spaced(fields.FHRSID),
    council: once(spaced(fields.LocalAuthorityCode)),
    name: spaced(fields.BusinessName),
    type: once(spaced(fields.BusinessType)),
    street,
    postcode,
    ...(position && { position }),
    isHome: !street && !postcode && !position,
  };
}

const site = "https://ratings.food.gov.uk";
const fileOf = (code: string) => `${site}/api/open-data-files/FHRS${code}en-GB.xml`;

type Options = {
  get: (url: string, options: RequestInit) => Promise<Response>;
  wait: (ms: number) => Promise<unknown>;
  /** With fewer councils than this, something is wrong with the whole register. */
  fewest: number;
  /** In bytes. The largest is about 10 MB. */
  largest: number;
};

/**
 * The whole register, through a folder that keeps the files. It uses the files that are there and asks for
 * the others, so a run that was cut off goes on. Give each month a new folder. It throws if the register
 * can't be read at all.
 */
export async function download(folder: string, options: Partial<Options> = {}): Promise<Register> {
  const { fewest = 300, ...others } = options;
  const { get, wait, largest }: Omit<Options, "fewest"> = {
    get: fetch,
    wait: (ms) => new Promise((done) => setTimeout(done, ms)),
    largest: 64_000_000,
    ...others,
  };
  await mkdir(folder, { recursive: true });

  /** What `read` makes of a file: from the folder, or else from the site, in two tries. */
  async function fetched<T>(name: string, url: string, read: (text: string) => T) {
    const path = join(folder, name);
    try {
      return read(await readFile(path, "utf8"));
    } catch {
      // It isn't there, or isn't whole.
    }
    const attempt = async () => {
      const text = await getText(url, get, largest);
      const result = read(text);
      await writeFile(`${path}.new`, text);
      await rename(`${path}.new`, path);
      return result;
    };
    return attempt().catch(async () => {
      await wait(10_000);
      return attempt();
    });
  }

  const unreadable = (why: string) => new Error(`The register can't be read: ${why}`);
  const names = await fetched("open-data.html", `${site}/open-data`, (html) => {
    const found = councilsIn(html);
    if (found.size < fewest) throw new Error(`its page lists ${found.size} councils`);
    return found;
  }).catch((error: unknown) => {
    throw unreadable(whyOf(error));
  });

  const codes = [...names.keys()];
  const read = new Map<string, Registered[]>();
  const reasons = new Map<string, string>();
  const left = codes.values();
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (const code of left) {
        try {
          read.set(code, await fetched(`${code}.xml`, fileOf(code), readCouncil));
        } catch (error) {
          reasons.set(code, whyOf(error));
        }
      }
    }),
  );
  if (read.size < fewest) {
    const [why = "no reason"] = reasons.values();
    throw unreadable(`${read.size} of ${codes.length} councils could be read. One failed: ${why}`);
  }
  return {
    entries: codes.flatMap((code) => read.get(code) ?? []),
    councils: codes.filter((code) => read.has(code)),
    failed: codes.filter((code) => !read.has(code)),
    names,
    reasons,
  };
}

/** `fetch` itself only says "fetch failed", with the reason inside. */
function whyOf(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message;
}

async function getText(url: string, get: Options["get"], largest: number) {
  const response = await get(url, {
    headers: { "user-agent": "TasteDiary place-cleaner" },
    // The address is ours to choose, not the answer's.
    redirect: "error",
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || !response.body) throw new Error(`${url} answered ${response.status}`);
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > largest) throw new Error(`${url} is too large`);
    parts.push(part);
  }
  return Buffer.concat(parts).toString();
}

/** The code and name of each council with an English file. Only the digits are used from a link. */
function councilsIn(html: string) {
  const names = new Map<string, string>();
  let code: string | undefined;
  let text = "";
  const parser = new Parser({
    onopentag(tag, { href }) {
      if (tag !== "a") return;
      code = /^\/api\/open-data-files\/FHRS(\d{1,6})en-GB\.xml$/.exec(href ?? "")?.[1];
      text = "";
    },
    ontext(part) {
      text += part;
    },
    onclosetag(tag) {
      if (tag !== "a" || !code) return;
      if (!names.has(code)) names.set(code, spaced(text).replace(/ \(English language\)$/, ""));
      code = undefined;
    },
  });
  parser.end(html);
  return names;
}

/** They cook, but aren't where someone goes to eat. */
const isElse = ({ type }: Registered) =>
  /^(school|hospital|manufacturer|importer|distributor|farmer)/i.test(type);

const near = 150;
// At least 150 m each way as far north as Shetland, so whatever is near is in one of nine squares.
const squareOf = ({ longitude, latitude }: Position) =>
  [Math.floor(longitude / 0.0028), Math.floor(latitude / 0.00135)] as const;
const squareKey = (x: number, y: number) => x * 1_000_000 + y;

const wholePostcode = /^([A-Z]{1,2}\d[A-Z\d]?) \d[A-Z]{2}$/;
const outwardOf = (postcode: string) => wholePostcode.exec(postcode)?.[1];
/** Empty unless it is whole. Some have only "M1", which is half a town. */
const wholeOf = (postcode: string) => {
  const tidy = toPostcode(postcode);
  return wholePostcode.test(tidy) ? tidy : "";
};

/** A company often gives both its own name and the one over the door. */
const tradesAs = /\s(?:t\/a|trading as)\s/i;
const namesOf = (name: string) => (tradesAs.test(name) ? [name, ...name.split(tradesAs)] : [name]);

const startsWithWords = (long: string, short: string) => long.startsWith(`${short} `);

/** A list for each key. */
class Lists<Key, One> extends Map<Key, One[]> {
  add(key: Key, one: One) {
    const list = this.get(key);
    if (list) list.push(one);
    else this.set(key, [one]);
  }
}

type Named = { entry: Registered; names: string[]; cores: string[] };

/**
 * Finds places in the register. `failed` and `councils` are those of `download`: the councils that
 * couldn't be read this time, and those that were.
 */
export function matcher(
  entries: Registered[],
  language: string,
  failed: string[] = [],
  councils: string[] = entries.map(({ council }) => council),
) {
  const readCouncils = new Set(councils);
  const ids = new Set(entries.map(({ id }) => id));
  const homes = new Map(entries.flatMap((entry) => (entry.isHome ? [[entry.id, entry]] : [])));
  const bySquare = new Lists<number, Named>();
  const byPostcode = new Lists<string, Named>();
  const byDoor = new Lists<string, Registered>();
  /** Of every unit and type. */
  const byNumber = new Lists<string, Registered>();
  const byOutward = new Lists<string, Registered>();
  /** Everyone with a name, and whether that is one entry. */
  const byName = new Lists<string, Registered>();
  /** How many entries have each word in their name. */
  const wordCounts = new Map<string, number>();

  for (const entry of entries) {
    const names = namesOf(entry.name);
    const cores = names.map((name) => coreName(name, language));
    for (const core of new Set(cores)) if (core) byName.add(core, entry);
    for (const word of new Set(cores.flatMap((core) => core.split(" ")))) {
      wordCounts.set(word, (wordCounts.get(word) ?? 0) + 1);
    }
    if (entry.isHome) continue;
    const named = { entry, names, cores };
    if (entry.position) bySquare.add(squareKey(...squareOf(entry.position)), named);
    const postcode = wholeOf(entry.postcode);
    if (postcode) byPostcode.add(postcode, named);
    const outward = outwardOf(entry.postcode);
    if (outward) byOutward.add(outward, entry);
    const door = isElse(entry) ? undefined : doorKey(entry.street);
    if (door) byDoor.add(door, entry);
    const number = numberKey(entry.street);
    if (number) byNumber.add(number, entry);
  }

  const metresTo = (place: Position, { position }: Registered) =>
    position ? metresBetween(place, position) : Infinity;

  /** Few have it, so two at one door that do are one. "Golden" is in hundreds of names. */
  const isRare = (word: string) => isTelling(word, language) && (wordCounts.get(word) ?? 0) <= 50;

  /** For two at the very same door: "Exampel's Pizza" is "Exampels", and so is "Little Exampels". */
  function isNearlyOne(one: string, other: string, address: string) {
    if (likenessOf(one, other) >= 0.8) return true;
    // The street and town are in the names of many.
    const around = plainName(address).split(" ");
    const saysWhich = (word: string) => isRare(word) && !around.includes(word);
    const [words, others] = [one.split(" "), other.split(" ")];
    const [first, second] = [words[0]!, others[0]!];
    if (saysWhich(first) && saysWhich(second) && likenessOf(first, second) >= 0.75) return true;
    const [short, long] = words.length < others.length ? [words, others] : [others, words];
    return short.some(saysWhich) && short.every((word) => long.includes(word));
  }

  const around = (place: Position) => {
    const [x, y] = squareOf(place);
    return [-1, 0, 1].flatMap((right) =>
      [-1, 0, 1].flatMap((up) => bySquare.get(squareKey(x + right, y + up)) ?? []),
    );
  };

  /**
   * 2 for the same name, 1 for one with its street or town added, 0 for another. At the very same door
   * anything may be added, as in "Costa" and "Costa Coffee".
   */
  function likeness(
    place: Tidied,
    core: string,
    { entry, names, cores }: Named,
    atDoor: Registered[],
  ) {
    if (cores.includes(core)) return 2;
    const isAtDoor = atDoor.includes(entry);
    if (isAtDoor && cores.some((other) => other && isNearlyOne(core, other, place.address)))
      return 1;
    // Comparing names is slow, and most don't even start alike.
    const isLike = cores.some(
      (other, index) =>
        other &&
        (startsWithWords(core, other) || startsWithWords(other, core)) &&
        (isAtDoor ||
          isSameName({ ...place, name: names[index]!, address: entry.street }, place, language)),
    );
    return isLike ? 1 : 0;
  }

  /** Who is in the first half of its postcode, or else within about 150 m. */
  const neighboursOf = (place: Tidied) =>
    byOutward.get(outwardOf(toPostcode(place.postcode)) ?? "") ??
    around(place).map(({ entry }) => entry);

  /**
   * The only entry with this name, if it is a home and its council has others around the place. None
   * while a council is missing, because that one may have the same name.
   */
  function homeOf(place: Tidied, core: string) {
    const [only, ...others] = byName.get(core) ?? [];
    if (!only?.isHome || others.length || failed.length) return undefined;
    return neighboursOf(place).some(({ council }) => council === only.council) ? only : undefined;
  }

  function find(place: Tidied): Registered | undefined {
    const core = coreName(place.name, language);
    if (!core) return undefined;
    const postcode = wholeOf(place.postcode);
    const atDoor = byDoor.get(doorKey(place.street) ?? "") ?? [];
    let best: { entry: Registered; score: number[] } | undefined;
    for (const named of new Set([...around(place), ...(byPostcode.get(postcode) ?? [])])) {
      const { entry } = named;
      const metres = metresTo(place, entry);
      if (metres > near && (!postcode || entry.postcode !== postcode)) continue;
      const like = likeness(place, core, named, atDoor);
      if (!like) continue;
      const score = [isElse(entry) ? 0 : 1, like, -metres];
      if (!best || isMore(score, best.score)) best = { entry, score };
    }
    return best && !isElse(best.entry) ? best.entry : (homeOf(place, core) ?? best?.entry);
  }

  /** Every business at the same number, street and unit, whatever its name. */
  const atDoor = (place: Tidied) => nearby(place, byDoor.get(doorKey(place.street) ?? ""));

  /** Every business at the same number and street, in any unit and of any type. */
  const atNumber = (place: Tidied) => nearby(place, byNumber.get(numberKey(place.street) ?? ""));

  /** Many towns have the same street. */
  function nearby(place: Tidied, list: Registered[] = []) {
    const postcode = wholeOf(place.postcode);
    return list.filter(
      (entry) => metresTo(place, entry) <= near || (postcode !== "" && entry.postcode === postcode),
    );
  }

  /** The council of the nearest of its neighbours. */
  function councilNear(place: Tidied): string | undefined {
    let best: { council: string; metres: number } | undefined;
    for (const entry of neighboursOf(place)) {
      const metres = metresTo(place, entry);
      if (!best || metres < best.metres) best = { council: entry.council, metres };
    }
    return best?.council;
  }

  /** Whether this council was read. Not if it failed, nor if the agency no longer lists it. */
  const hasRead = (council: string) => readCouncils.has(council);

  /** Whether it still has the entry with this ID, wherever that is now. */
  const hasEntry = (id: string) => ids.has(id);

  /** The entry with this ID, if it is a home. */
  const homeWith = (id: string) => homes.get(id);

  /**
   * Whether we would know if this place were in the register. When a council failed, we don't know where
   * it begins. So it takes the place itself, or a neighbour with the very same postcode. A home with its
   * name then leaves it open too, because we can't tell whose it is.
   */
  function isRead(place: Tidied) {
    if (!failed.length) return entries.length > 0;
    if (find(place)) return true;
    const sameName = byName.get(coreName(place.name, language)) ?? [];
    return byPostcode.has(wholeOf(place.postcode)) && !sameName.some(({ isHome }) => isHome);
  }

  return { find, atDoor, atNumber, councilNear, hasRead, hasEntry, homeWith, isRead };
}

function doorKey(street: string) {
  const door = doorOf(street);
  return door && [door.numbers, door.street, door.unit ?? ""].join("|");
}

function numberKey(street: string) {
  const door = doorOf(street);
  return door && [door.numbers, door.street].join("|");
}

/** Compares the first number, then the second, and so on. */
function isMore(one: number[], other: number[]) {
  const at = one.findIndex((number, index) => number !== other[index]);
  return at >= 0 && one[at]! > other[at]!;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  if (!folder) throw new Error("Say which folder: node src/register.ts out/register");
  const { entries, councils, failed, names, reasons } = await download(folder);
  const homes = entries.filter(({ isHome }) => isHome).length;
  console.log(`${councils.length} councils, ${entries.length} entries, ${homes} of them homes`);
  console.log(`${failed.length} failed`);
  for (const code of failed) console.log(`${code} ${names.get(code)}: ${reasons.get(code)}`);
}
