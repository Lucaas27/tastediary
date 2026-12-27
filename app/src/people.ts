import { sameName } from "./names";
import { countOf, type Entry } from "./places";

// The people you eat with. Each is only a name on your visits, and everything here is worked out on
// the phone.

/** The visits that have this person, in the order given. */
export const visitsWith = (entries: Entry[], name: string) =>
  entries.filter(({ visit }) => visit.people.some((one) => sameName(one, name)));

export const togetherWords = (visits: number) => `${countOf(visits, "visit")} together`;

/** Where someone's page is. The router reads what is in an address twice, so "50%20" needs a code of its own. */
export const pageOf = (name: string) =>
  ({ pathname: "/with", params: { name: encodeURIComponent(name) } }) as const;
