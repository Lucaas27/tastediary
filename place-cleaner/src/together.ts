import { chainsIn, isBranch } from "./evidence.ts";
import type { Known, Seen } from "./gather.ts";
import { join, sharingContact, type Joined } from "./join.ts";
import type { Remembered } from "./memory.ts";
import { isNamedIn } from "./names.ts";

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
  const all = places.map((place) => {
    // The other IDs in `replaces` are from earlier months and no longer here.
    const doubles = place.replaces.flatMap(({ id }) => byId.get(id) ?? []);
    return { place, ...combined(byId.get(place.id)!, doubles) };
  });
  const others = otherNames(all, language);
  return [
    ...all.map(({ place, evidence, link }): Together => {
      const own = byId.get(place.id)!;
      const isChain = isBranch(place, chains, language);
      return {
        place: others.has(place.id) ? { ...place, isMaybeDouble: true } : place,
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

/**
 * Places that share a page or phone number with one beside them that the register has, while it doesn't have
 * them. That is mostly an old or other name of the same business. It can be a second one, so they aren't joined.
 * A kitchen inside a pub has the pub's phone number, but often a website of its own.
 */
function otherNames(rows: { place: Joined; evidence: Seen }[], language: string) {
  const places = rows.map(({ place }) => place);
  const inRegister = new Set<string>();
  const hasOwnWebsite = new Set<string>();
  for (const { place, evidence } of rows) {
    const isOpen = place.status !== "permanently_closed";
    if (evidence.register === "public" && isOpen) inRegister.add(place.id);
    if (evidence.website !== "dead" && isNamedIn(place, language)) hasOwnWebsite.add(place.id);
  }
  // Overture's score counts too, because the register can have the right place under its company's name.
  const less = (field: "phone" | "page") =>
    sharingContact(places, field).flatMap((group) => {
      const surest = Math.max(
        ...group.filter(({ id }) => inRegister.has(id)).map(({ confidence }) => confidence),
      );
      return group
        .filter(({ id, confidence }) => !inRegister.has(id) && confidence <= surest)
        .map(({ id }) => id);
    });
  return new Set([...less("page"), ...less("phone").filter((id) => !hasOwnWebsite.has(id))]);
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
      isPremises: match.evidence.isPremises,
      isReplacedAtDoor: !isIn(match.evidence) && door.evidence.isReplacedAtDoor,
      website,
      saysClosed,
      saysShop,
      isAboutPlace,
      menu,
    },
  };
}
