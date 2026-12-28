import { plainName } from "./names";
import type { Person } from "./places";

// Finds which names in the diary could be someone who shares scores. All of it stays on the phone.

/** Shorter names differ by one letter too often: Ana and Ava are two people. */
const longEnough = 4;

const firstOf = (name: string) => plainName(name).split(/\s+/)[0] ?? "";

/** Whether one letter was added, left out or changed. */
function isOneLetterOff(a: string, b: string) {
  const [short, long] = [[...a], [...b]].sort((one, other) => one.length - other.length);
  if (!short || !long || short.length < longEnough || long.length - short.length > 1) return false;
  const start = short.findIndex((letter, index) => letter !== long[index]);
  if (start === -1) return true;
  const rest = short.slice(short.length === long.length ? start + 1 : start).join("");
  return rest === long.slice(start + 1).join("");
}

/** How far apart two names are, from 0, or undefined when they aren't alike. */
function distance(a: string, b: string) {
  if (plainName(a) === plainName(b)) return 0;
  const [one, other] = [firstOf(a), firstOf(b)];
  if (one === other) return 1;
  if (one.startsWith(other) || other.startsWith(one)) return 2;
  return isOneLetterOff(one, other) ? 3 : undefined;
}

/** The people whose name is like this one, the closest first, then those most often with you. */
export function similarNames<T extends Person>(name: string, people: T[]): T[] {
  if (!plainName(name)) return [];
  return people
    .flatMap((person) => {
      const far = distance(name, person.name);
      return far === undefined ? [] : [{ person, far }];
    })
    .sort((a, b) => a.far - b.far || b.person.visits - a.person.visits)
    .map(({ person }) => person);
}
