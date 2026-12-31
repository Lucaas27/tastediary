import { correctionFor, type Correction } from "./corrections.ts";
import { evidenceFor, placesIn, type WebsiteMemory } from "./evidence.ts";
import type { Remembered } from "./memory.ts";
import { matcher } from "./register.ts";
import type { Tidied } from "./types.ts";

// The third stage: what we know about each entry by itself.

export type Seen = ReturnType<typeof evidenceFor>;

/** One entry of Overture, or one that it left out and that we remembered. */
export type Known = {
  place: Tidied;
  evidence: Seen;
  /** The website to show, if somebody looked at it and it isn't dead. */
  link?: string;
};

/**
 * The places that Overture has no more, as they were. Not what was removed, unless a correction wants it.
 */
export function leftOut(
  places: Tidied[],
  before: Map<string, Remembered>,
  corrections: Map<string, Correction>,
) {
  const here = new Set(places.map(({ id }) => id));
  return [...before.values()]
    .filter((old) => {
      const wanted = correctionFor(old, corrections)?.answer ?? old.answer;
      return !here.has(old.id) && (old.answer !== "removed" || wanted !== "removed");
    })
    .map(({ place }) => place);
}

/** Overture's releases in a row without a place, this one included. */
export function missingIn(places: Tidied[]) {
  const here = new Set(places.map(({ id }) => id));
  return ({ id, missing }: Remembered) => (here.has(id) ? 0 : missing + 1);
}

type Sources = {
  language: string;
  before: Map<string, Remembered>;
  missing: (place: Remembered) => number;
  websites?: WebsiteMemory;
  register?: { entries: Parameters<typeof matcher>[0]; failed: string[]; councils: string[] };
};

/** What we know about each entry by itself. */
export function gather(
  places: Tidied[],
  { language, before, missing, websites, register }: Sources,
) {
  const matched =
    register && matcher(register.entries, language, register.failed, register.councils);
  const missed = ({ id }: Tidied) => {
    const old = before.get(id);
    return old ? missing(old) : 0;
  };
  const has = matched ? placesIn(places, matched, missed) : () => false;
  return places.map((place): Known => {
    const old = before.get(place.id);
    const evidence = evidenceFor(
      { ...place, replaces: [], isMaybeDouble: false },
      {
        language,
        register: matched,
        websites,
        before: old && { ...old, missing: missing(old) },
        // Only known after joining, because double entries would make a chain of one shop.
        chains: new Set(),
        places: has,
      },
    );
    const link = websites ? shownLink(place.website, websites) : place.website;
    return { place, evidence, ...(link && { link }) };
  });
}

/** As place-data does: only a website that somebody looked at and that isn't dead. */
function shownLink(website: string | undefined, websites: WebsiteMemory) {
  if (!website || !Object.hasOwn(websites, website)) return undefined;
  const site = websites[website]!;
  return site.isDead ? undefined : (site.to ?? website);
}

export function countEvidence(rows: Known[]) {
  const counts = new Map<string, number>();
  const add = (what: string) => counts.set(what, (counts.get(what) ?? 0) + 1);
  for (const { place, evidence, link } of rows) {
    add(`register ${evidence.register}`);
    add(`website ${evidence.website}`);
    if (evidence.missing > 0) add("left out by Overture");
    if (evidence.missing >= 6) add("left out by Overture six times or more");
    if (place.website && !link && evidence.website === "unknown")
      add("with a website that nobody opened");
  }
  const each = [...counts].toSorted(([a], [b]) => (a < b ? -1 : 1));
  return [`${rows.length} entries`, ...each.map(([what, many]) => `${many} ${what}`)].join(", ");
}
