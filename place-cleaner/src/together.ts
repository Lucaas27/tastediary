import { chainsIn } from "./evidence.ts";
import type { Known, Seen } from "./gather.ts";
import { join, type Joined } from "./join.ts";
import type { Remembered } from "./memory.ts";
import { coreName } from "./names.ts";

// The fourth stage: joins the entries, and what we know about them.

export type Together = Omit<Known, "place"> & {
  place: Joined;
  /** By itself, not through an entry that it replaces, which may be gone next month. */
  isInRegister: boolean;
  /** Another place replaces it. */
  isDouble?: true;
};

const isIn = ({ register }: Seen) => register === "public" || register === "home";

export const alone = ({ place, ...rest }: Known): Together => ({
  ...rest,
  place: { ...place, replaces: [], isMaybeDouble: false },
  isInRegister: isIn(rest.evidence),
});

/** The places after joining, and behind them the entries that went into another. */
export function together(
  rows: Known[],
  before: Map<string, Remembered>,
  language: string,
): Together[] {
  const byId = new Map(rows.map((row) => [row.place.id, row]));
  const old = new Map(
    [...before].map(([id, { answer, replaces }]) => [
      id,
      { answer, replaces, missing: byId.get(id)?.evidence.missing },
    ]),
  );
  const places = join(
    rows.map(({ place }) => place),
    old,
    language,
  );
  const chains = chainsIn(places, language);
  const kept = new Set(places.map(({ id }) => id));
  return [
    ...places.map((place): Together => {
      const own = byId.get(place.id)!;
      // The other IDs in `replaces` are from earlier months and no longer here.
      const doubles = place.replaces.flatMap(({ id }) => byId.get(id) ?? []);
      const { evidence, link } = combined(own, doubles);
      const isChain = chains.has(coreName(place.name, language));
      return {
        place,
        evidence: { ...evidence, isChain },
        ...(link && { link }),
        isInRegister: isIn(own.evidence),
      };
    }),
    ...rows
      .filter(({ place }) => !kept.has(place.id))
      .map((row): Together => ({ ...alone(row), isDouble: true })),
  ];
}

/** What we know about a place and its doubles together. `join` took its website and address in the same way. */
function combined(own: Known, doubles: Known[]): Omit<Known, "place"> {
  const all = [own, ...doubles];
  const site = all.find(({ place }) => place.website) ?? own;
  const door = all.find(({ place }) => place.street) ?? own;
  const match =
    all.find(({ evidence }) => evidence.register === "public") ??
    all.find(({ evidence }) => evidence.register === "home") ??
    own;
  const { website, saysClosed, saysShop, isAboutPlace, menu } = site.evidence;
  return {
    link: site.link,
    evidence: {
      ...own.evidence,
      register: match.evidence.register,
      isReplacedAtDoor: !isIn(match.evidence) && door.evidence.isReplacedAtDoor,
      website,
      saysClosed,
      saysShop,
      isAboutPlace,
      menu,
    },
  };
}
