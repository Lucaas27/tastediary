import type { Kind } from "./places";

// An older version of the app can't read a visit with a kind of place it doesn't know. So everywhere
// outside this phone's own database, `kind` keeps one of the first five for good, and `exactKind` beside it
// says the real one. Only code at those edges uses this. It imports only types: `place-data/` runs it in Node.

/** What `kind` says for each. The two newer ones belong with the one that older versions show. */
const firstKindOf: Record<Kind, Kind> = {
  Coffee: "Coffee",
  Restaurant: "Restaurant",
  "Pub or bar": "Pub or bar",
  Bakery: "Bakery",
  "Sweets and desserts": "Bakery",
  Drinks: "Coffee",
  Takeaway: "Takeaway",
};
/** What anything from outside may say. */
type Said = { kind?: unknown; exactKind?: unknown };

const isKind = (value: unknown): value is Kind =>
  typeof value === "string" && Object.hasOwn(firstKindOf, value);

export const written = (kind: Kind) => ({ kind: firstKindOf[kind], exactKind: kind });

/**
 * Whether it says for sure which kind it is. An older version can change `kind` and leave `exactKind` as it
 * was, so it counts only with the `kind` it belongs to.
 */
export const isExact = ({ kind, exactKind }: Said) =>
  isKind(exactKind) && firstKindOf[exactKind] === kind;

/** Undefined when it says none that this version knows. */
export function readKind(said: Said): Kind | undefined {
  if (isExact(said)) return said.exactKind as Kind;
  return isKind(said.kind) ? said.kind : undefined;
}

/** A kind added after this version of the app. */
export const isLater = (exactKind: unknown) =>
  typeof exactKind === "string" && exactKind !== "" && !isKind(exactKind);

/** Whether a place that older versions or older place files call this may really be a newer kind. */
export const mayBeNewer = (kind: Kind) =>
  Object.entries(firstKindOf).some(([exact, first]) => first === kind && exact !== kind);
