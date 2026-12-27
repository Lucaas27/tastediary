import { sameName } from "./names";
import { countOf, type Entry, type Person } from "./places";

// The people you eat with. Each is only a name on your visits, and everything here is worked out on
// the phone.

/** The visits that have this person, in the order given. */
export const visitsWith = (entries: Entry[], name: string) =>
  entries.filter(({ visit }) => visit.people.some((one) => sameName(one, name)));

export const togetherWords = (visits: number) => `${countOf(visits, "visit")} together`;

/** How many people are offered before you type. */
const mostOffered = 10;

/** The people most often with you who aren't in `without`. `people` has the most recent first. */
export const oftenWith = (people: Person[], without: string[]) =>
  people
    .filter(({ name }) => !without.some((other) => sameName(other, name)))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, mostOffered);

/** Where someone's page is. The router reads what is in an address twice, so "50%20" needs a code of its own. */
export const pageOf = (name: string) =>
  ({ pathname: "/with", params: { name: encodeURIComponent(name) } }) as const;
