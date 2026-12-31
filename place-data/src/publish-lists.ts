import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { PlaceRow } from "../../app/src/squares.ts";
import type { Bucket } from "./bucket.ts";
import { buildRows, versionName, type Build, type Version } from "./build.ts";
import { tooOld, readCleanList, type CleanList, type CleanPlace } from "./clean-list.ts";
import { applyCorrections, readCorrections, type Correction } from "./corrections.ts";
import { countries as published, type PublishedCountry } from "./countries.ts";
import { creditsFor } from "./credits.ts";
import { keepCopy, openList, readCopy, type Inbox, type ListFile } from "./inbox.ts";
import { sameLinks } from "./links-file.ts";
import { cleanLinks } from "./links.ts";
import { listProblems, type Accept } from "./list-problems.ts";
import { cleanRow } from "./place.ts";
import { problems, tooLarge } from "./problems.ts";
import { release } from "./release.ts";

export type Wanted = {
  inbox?: Inbox;
  bucket?: Bucket;
  countries: PublishedCountry[];
  /** The text of `place-cleaner/corrections.json`. */
  corrections: string;
  /** The IDs of places that must be there, by the country's code. */
  wellKnown: Record<string, string[]>;
  /** What phones have now. */
  current?: Version;
  /** Only this country takes a new list. That the others don't isn't a problem. */
  only?: string;
  /** Everyone's last list again, with the corrections as they are now. */
  sameLists: boolean;
  again: boolean;
  accept: Accept;
  now: Date;
  log: (line: string) => void;
};

/** One country's list with our corrections on it, built alone. */
type Ready = {
  country: PublishedCountry;
  list: CleanList;
  rows: PlaceRow[];
  built: Build;
  /** How many corrections were of places in it. */
  corrected: number;
  /** The version that the list first went out with. Left out when it is new. */
  first?: string;
  /** What to keep a copy of, when it is new. */
  file?: ListFile;
};

type Offer = { ready: Ready } | { problems: string[] } | "already live";

/**
 * Publishes one version from the clean list of each country. A country whose new list has a problem goes out
 * with its last one, and the others with their new one. One that phones never had is left out until its first
 * list is good. Throws, with nothing published, when we have no copy of what phones have now. `built` is there in a dry run too. `held` names each country whose new list didn't go out, and why.
 */
export async function publishLists(
  wanted: Wanted,
): Promise<{ built?: Build; published: boolean; held: string[] }> {
  const { bucket, current, log } = wanted;
  const corrections = readCorrections(wanted.corrections);
  if (!bucket) {
    log(
      "Without the bucket this is compared with nothing. Publishing compares it with the last list.",
    );
  }

  const chosen: Ready[] = [];
  const held: string[] = [];
  const stuck: string[] = [];
  for (const country of wanted.countries) {
    const { code } = country;
    const last = await lastReady(country, corrections, wanted);
    const takesNew = !wanted.sameLists && (wanted.only ?? code) === code;
    // In a dry run nobody can read the last list of a country that isn't asked for.
    if (!takesNew && !bucket) {
      log(`${code}: left out of this dry run.`);
      continue;
    }

    const offer = takesNew ? await newReady(country, last, corrections, wanted) : undefined;
    if (typeof offer === "object" && "ready" in offer) {
      chosen.push(offer.ready);
      continue;
    }
    if (offer === "already live") log(`${code}: this list is already live.`);
    const wrong = typeof offer === "object" ? offer.problems : [];
    for (const problem of wrong) log(`${code}: ${problem}`);
    if (!last && bucket && current?.countries && !current.countries[code]) {
      log(`${code}: left out, because phones never had it.`);
      if (wrong.length > 0) held.push(`${code}: ${inShort(wrong)}`);
      continue;
    }
    if (!last) {
      const why = wrong.length > 0 ? wrong : ["There is no copy of a last list."];
      stuck.push(...why.map((problem) => `${code}: ${problem}`));
      continue;
    }
    // Our corrections are new, so even a list that went out before is looked at again.
    const unsafe = problems(last.built, undefined, true, true, country);
    stuck.push(...unsafe.map((problem) => `${code}, its last list: ${problem}`));
    chosen.push(last);
    if (wrong.length > 0) held.push(`${code}: ${inShort(wrong)}`);
  }
  stopIf(stuck);

  const isWanted = chosen.some(({ file }) => file) || wanted.sameLists || wanted.again;
  if (chosen.length === 0 || !isWanted) {
    log("There is no new list to publish.");
    return { published: false, held };
  }

  const built = together(chosen, wanted.now);
  const { version, places, squares } = built.about;
  log(`Version ${version}: ${places} places in ${squares} squares.`);
  const unused = chosen.reduce((left, { corrected }) => left - corrected, corrections.size);
  if (unused > 0) log(`${unused} corrections are of places that aren't in these lists.`);
  stopIf(wholeProblems(built));

  if (!bucket) return { built, published: false, held };
  for (const { country, file } of chosen) {
    if (file) await keepCopy(bucket, country.code, version, file);
  }
  await release(built, bucket);
  log(`Phones now get version ${version}. Before: ${current?.version ?? "nothing"}.`);
  return { built, published: true, held };
}

function stopIf(found: string[]) {
  if (found.length > 0) throw new Error(`Not published:\n- ${found.join("\n- ")}`);
}

const inShort = ([first = "", ...more]: string[]) =>
  more.length > 0 ? `${first} (and ${more.length} more)` : first;

/** The list that this country has on phones now, from our copy. */
async function lastReady(
  country: PublishedCountry,
  corrections: Map<string, Correction>,
  { bucket, current, now }: Wanted,
): Promise<Ready | undefined> {
  const first = current?.countries?.[country.code]?.list;
  if (!bucket || !first) return undefined;
  const list = await readCopy(bucket, country, first);
  return { ...readyOf(country, list, corrections, now), first };
}

/** The new list of this country, if it is safe to publish. */
async function newReady(
  country: PublishedCountry,
  last: Ready | undefined,
  corrections: Map<string, Correction>,
  { inbox, bucket, current, wellKnown, again, accept, now, log }: Wanted,
): Promise<Offer> {
  const { code } = country;
  let file: ListFile | undefined;
  let list: CleanList;
  try {
    file = await inbox?.read(code);
    if (!file) return { problems: ["There is no new list."] };
    const made = madeAt(file.about);
    // Before anything else, also when it is already live: a machine that is off offers the same list for ever.
    const old = tooOld(made, now);
    if (old) return { problems: [old] };
    if (last && !again && made === last.list.made) return "already live";
    // Nobody makes an older one on purpose, and it would bring back what has changed since.
    if (last && Date.parse(made) < Date.parse(last.list.made)) {
      return { problems: ["The list was made before the one that is live."] };
    }
    list = readCleanList(openList(file.list), file.about, country);
  } catch (error) {
    return { problems: [error instanceof Error ? error.message : String(error)] };
  }

  const ready = { ...readyOf(country, list, corrections, now), file };
  const { places, squares } = ready.built.about;
  log(`${code}: a new list with ${places} places in ${squares} squares.`);
  const removed = removedByHand(last?.list.places ?? [], corrections);
  const known = (wellKnown[code] ?? []).filter((id) => !removed.has(id));
  const found = [
    // Without the bucket nobody knows whether it is the first.
    ...listProblems(
      list.places,
      last?.list.places,
      known,
      { ...accept, drop: accept.drop || !bucket },
      country,
    ),
    ...problems(
      ready.built,
      last?.built.about ?? (bucket && fromOldWay(country, current)),
      accept.drop,
      true,
      country,
    ),
  ];
  if (!wellKnown[code]?.length) found.push("Nobody has named its well-known places.");
  return found.length > 0 ? { problems: found } : { ready };
}

function readyOf(
  country: PublishedCountry,
  list: CleanList,
  corrections: Map<string, Correction>,
  now: Date,
): Ready {
  const { places, unused } = applyCorrections(list.places, corrections);
  const rows = places.map((place) => cleanRow(place, cleanLinks(place)));
  const built = buildRows(rows, list.release, { now });
  return { country, list, rows, built, corrected: corrections.size - unused };
}

/** When the list says that it was made. Nobody has checked the description yet, so it can be anything. */
function madeAt(about: string) {
  try {
    const made: unknown = JSON.parse(about)?.made;
    return typeof made === "string" ? made : "";
  } catch {
    // Its error would show some of the text.
    return "";
  }
}

/** Before the first clean list, phones have a version from Overture itself, with the UK only. */
const fromOldWay = ({ code }: PublishedCountry, current?: Version) =>
  code === "GB" && !current?.countries ? current : undefined;

/** The IDs that we took away: those we named, and those of last month's places that went because of it. */
function removedByHand(before: CleanPlace[], corrections: Map<string, Correction>) {
  const named = [...corrections].filter(([, { answer }]) => answer === "removed");
  const left = new Set(applyCorrections(before, corrections).places.map(({ id }) => id));
  const went = before.filter(({ id }) => !left.has(id));
  return new Set([
    ...named.map(([id]) => id),
    ...went.flatMap(({ id, replaces }) => [id, ...replaces.map((old) => old.id)]),
  ]);
}

/** One version with every country in it. */
function together(chosen: Ready[], now: Date): Build {
  const lists = chosen.map(({ country, list, rows, first = versionName(now) }) => [
    country.code,
    { list: first, release: list.release, made: list.made, places: rows.length },
  ]);
  const releases = chosen
    .map(({ list }) => list.release)
    .toSorted((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return buildRows(
    chosen.flatMap(({ rows }) => rows),
    releases.at(-1)!,
    {
      now,
      credits: creditsFor(chosen.map(({ country }) => country)),
      countries: Object.fromEntries(lists),
    },
  );
}

/** What only shows once the countries are together. Each one alone has passed `problems`. */
function wholeProblems({ rows, files, links }: Build): string[] {
  const found = tooLarge(files);
  const ids = [...rows.values()]
    .flat()
    .flatMap(([id, , , , , , , , , , replaces]) => [id, ...(replaces ?? []).map(([old]) => old)]);
  const twice = ids.length - new Set(ids).size;
  if (twice > 0)
    found.push(`${twice} IDs are there twice, as a place or as one that was replaced.`);
  if (!sameLinks(links, rows)) {
    found.push("The links for the server differ from those in the squares.");
  }
  return found;
}

/** Where a dry run puts its files, after emptying it. */
export const outFolder = (out?: string) =>
  out ? resolve(out) : fileURLToPath(new URL("../out", import.meta.url));

/** The options of `publish.ts` that this file brought, and those that they don't go with. */
type Options = {
  lists?: string;
  "same-lists"?: boolean;
  only?: string;
  "accept-changes"?: boolean;
  out?: string;
  websites?: string;
  "dry-run"?: boolean;
};

/** Why these options can't be used together, or undefined. */
export function wrongOptions(options: Options): string | undefined {
  const { lists, only, out, websites } = options;
  if (lists !== undefined && websites !== undefined) {
    return "--lists doesn't go with --websites: the websites in a clean list were checked already";
  }
  if (options["same-lists"]) {
    if (lists !== undefined) return "--same-lists takes no new lists, so it can't go with --lists";
    if (options["dry-run"]) return "--same-lists reads the bucket, so it can't be a dry run";
    if (only !== undefined) return "--same-lists is for every country, so it can't go with --only";
  } else if (lists === undefined && (only !== undefined || options["accept-changes"])) {
    return "--only and --accept-changes are for clean lists, so they need --lists";
  }
  if (only !== undefined && !Object.hasOwn(published, only))
    return "--only needs one of our countries";
  if (out !== undefined && !options["dry-run"]) return "--out is for a dry run";
  if (lists !== undefined && options["dry-run"]) {
    const emptied = outFolder(out);
    if (`${resolve(lists)}${sep}`.startsWith(`${emptied}${sep}`)) {
      return "--lists is in the folder that a dry run empties. Name another one with --out";
    }
  }
  return undefined;
}
