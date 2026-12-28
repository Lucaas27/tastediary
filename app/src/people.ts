import { useMemo } from "react";
import { eachName, plainName, sameName } from "./names";
import { countOf, type Entry, type Person, useEntries, visitLine } from "./places";
import { nameOnPhone, type Sharer, useSharing } from "./sharing";

// The people you eat with. Each is a name on your visits, and someone you share scores with can have
// several. Which ones is worked out on the phone, and the visits keep what was typed.

/** Someone on your visits. With `sharer`, all the names you gave them count as one. */
export type Known = Person & { sharer?: Sharer };

export const sharerCalled = (name: string, sharers: Sharer[]) =>
  sharers.find(({ names }) => names.some((one) => sameName(one, name)));

/** What to show for a name on a visit. */
export function calledNow(name: string, sharers: Sharer[]) {
  const sharer = sharerCalled(name, sharers);
  return sharer ? nameOnPhone(sharer) : name;
}

/** These names, with every other name of the same people. */
export const everyNameOf = (names: string[], sharers: Sharer[]) =>
  eachName([...names, ...names.flatMap((name) => sharerCalled(name, sharers)?.names ?? [])]);

/** The names of someone on your visits. */
export const namesOf = ({ name, sharer }: Known) => (sharer ? sharer.names : [name]);

/** Everyone on these visits once, in the order that they are first seen. */
export function eachPerson(entries: Pick<Entry, "visit">[], sharers: Sharer[]): Known[] {
  const byName = new Map(
    sharers.flatMap((sharer) => sharer.names.map((name) => [plainName(name), sharer] as const)),
  );
  const found = new Map<string, Known>();
  for (const { visit } of entries) {
    // Two names of one person, or one name twice, are still one visit.
    const there = new Map<string, Known>();
    for (const name of visit.people) {
      const sharer = byName.get(plainName(name));
      const key = sharer ? `id ${sharer.id}` : `name ${plainName(name)}`;
      if (there.has(key)) continue;
      there.set(
        key,
        found.get(key) ??
          (sharer
            ? { name: nameOnPhone(sharer), visits: 0, sharer }
            : { name: name.trim(), visits: 0 }),
      );
    }
    for (const [key, person] of there) found.set(key, { ...person, visits: person.visits + 1 });
  }
  return [...found.values()];
}

/** Everyone you've been out with, the most recent first. */
export function useEveryone() {
  const entries = useEntries();
  const { people } = useSharing();
  return useMemo(() => eachPerson(entries, people), [entries, people]);
}

/** What each visit's line says, with one name for each person. */
export function useVisitLine() {
  const { people: sharers } = useSharing();
  return ({ dishes, people }: Entry["visit"]) =>
    visitLine({ dishes, people: eachName(people.map((name) => calledNow(name, sharers))) });
}

/** The visits that have someone with one of these names, in the order given. */
export function visitsWith(entries: Entry[], names: string[]) {
  const wanted = new Set(names.map(plainName));
  return entries.filter(({ visit }) => visit.people.some((one) => wanted.has(plainName(one))));
}

export const togetherWords = (visits: number) => `${countOf(visits, "visit")} together`;

/** How many people are offered before you type. */
const mostOffered = 10;

/** The people most often with you who aren't in `without`. `people` has the most recent first. */
export const oftenWith = <T extends Known>(people: T[], without: string[]) =>
  people
    .filter((person) => !hasAnyOf(without, person))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, mostOffered);

/** Whether this person is among `names`, under any of their own. */
export const hasAnyOf = (names: string[], person: Known) =>
  namesOf(person).some((one) => names.some((other) => sameName(one, other)));

/**
 * Where someone's page is. The router reads what is in an address twice, so "50%20" needs a code of its
 * own. The ID is for someone you share scores with who has no name in your diary.
 */
export const pageOf = (name: string, id?: string) =>
  ({ pathname: "/with", params: { name: encodeURIComponent(name), ...(id && { id }) } }) as const;
