import { isId, type CleanPlace } from "./clean-list.ts";
import { countries } from "./countries.ts";
import { siteOf } from "./links.ts";

/** What a person looked at and said yes to. */
export type Accept = {
  /** Far fewer places than before, or many that were joined or hidden. Also the first list. */
  drop: boolean;
  /** Many other names, links to other sites, or places that nobody could compare. */
  changes: boolean;
};

/**
 * What changed too much since the last list of this country. Empty means that it can go on. Both lists are
 * as they came, without our corrections, so that ours never count.
 */
export function listProblems(
  list: CleanPlace[],
  before: CleanPlace[] | undefined,
  wellKnown: string[],
  accept: Accept,
  { name } = countries.GB!,
): string[] {
  const found: string[] = [];
  const ids = new Set(list.map(({ id }) => id));
  const replaced = new Set(oldIds(list));

  if (!before) {
    if (!accept.drop) found.push(`This is the first clean list of ${name}.`);
  } else {
    if (!accept.drop) found.push(...drops(list, before, ids, replaced));
    if (!accept.changes) found.push(...changes(list, before));
  }

  // Nothing skips this one. Whoever looks at it changes the list of well-known places.
  const missing = wellKnown.filter((id) => !ids.has(id) && !replaced.has(id));
  if (missing.length > 0) {
    found.push(
      `${missing.length} of ${wellKnown.length} well-known places are missing, such as ${missing[0]}.`,
    );
  }
  return found;
}

const oldIds = (list: CleanPlace[]) =>
  list.flatMap(({ replaces }) => replaces.map((old) => old.id));

/** A problem when more than this part of all did what the words say. */
function tooMany(part: number, all: number, limit: number, words: string) {
  if (part <= all * limit) return [];
  return [`${part} of ${all} ${words} (${((part / all) * 100).toFixed(1)}%).`];
}

function drops(
  list: CleanPlace[],
  before: CleanPlace[],
  ids: Set<string>,
  replaced: Set<string>,
): string[] {
  const shown = before.filter(({ answer }) => answer === "shown");
  const gone = shown.filter(({ id }) => !ids.has(id) && !replaced.has(id));
  const both = inBoth(list, new Map(before.map((place) => [place.id, place])));
  const turned = both.filter(([now, last]) => now.answer !== last.answer);
  // Doubles are found again each month, so only new ones count.
  const known = new Set(oldIds(before));
  const joined = [...replaced].filter((id) => !known.has(id));
  return [
    ...tooMany(gone.length, shown.length, 0.03, "shown places are gone"),
    ...tooMany(turned.length, both.length, 0.05, "places changed between shown and search only"),
    ...tooMany(joined.length, list.length, 0.01, "places were joined"),
  ];
}

/** A machine that was taken over could keep every place and change only where people are sent. */
function changes(list: CleanPlace[], before: CleanPlace[]): string[] {
  // An entry that was replaced and is back is compared with the place that replaced it.
  const known = new Map(
    before.flatMap((place) => [
      ...place.replaces.map(({ id }) => [id, place] as const),
      [place.id, place] as const,
    ]),
  );
  const both = inBoth(list, known);
  // Nothing says where their links should lead, so many of them could hide what the others can't.
  const added = list.length - both.length;
  const renamed = both.filter(([now, last]) => now.name !== last.name);
  const linked = both.filter(([now]) => sitesOf(now).some(Boolean));
  const moved = linked.filter(([now, last]) => {
    const old = sitesOf(last);
    // A link that only went away isn't counted: `problems.ts` notices when many do.
    return sitesOf(now).some((site, index) => site && site !== old[index]);
  });
  return [
    ...tooMany(added, list.length, 0.05, "places weren't in the last list"),
    ...tooMany(renamed.length, both.length, 0.05, "places have another name"),
    ...tooMany(moved.length, linked.length, 0.05, "places with links lead to another site"),
  ];
}

/** Each place that is in both lists: as it is now, and as it was. */
function inBoth(list: CleanPlace[], last: Map<string, CleanPlace>) {
  return list.flatMap((now): [now: CleanPlace, last: CleanPlace][] => {
    const old = last.get(now.id);
    return old ? [[now, old]] : [];
  });
}

/** Where its links lead. On Instagram everyone has the same site, so there it is the page. */
const sitesOf = ({ website, menu, instagram }: CleanPlace) => [
  website && siteOf(website),
  menu && siteOf(menu),
  instagram,
];

/** The IDs in `place-cleaner/test/well-known.json`, which has a name beside each. */
export function readWellKnown(text: string): string[] {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    // Said below.
  }
  const ids = typeof file === "object" && file !== null ? Object.keys(file) : [];
  if (ids.length === 0 || !ids.every(isId)) {
    throw new Error("The file of well-known places must be an object of IDs of Overture's");
  }
  return ids;
}
