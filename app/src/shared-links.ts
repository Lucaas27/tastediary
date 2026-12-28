import { useSyncExternalStore } from "react";
import { readAccount, whenAccountChanges } from "./account";
import { ask } from "./lists";
import type { PlaceInfo } from "./places";
import { isRecord } from "./records";

// The links of places in lists and meals, for when their part of the map isn't on this phone. The server
// gives them for a whole list, so it never hears which place someone opened. They are only in memory.
// Without them, a place shows what the phone knows.

let heard = new Map<string, unknown>();
/** The places that each address was asked about, because the links hardly change. */
let asked = new Map<string, Set<string>>();
let answers = 0;
const waiting = new Set<() => void>();

let owner = readAccount()?.profile.id;
whenAccountChanges(() => {
  const now = readAccount()?.profile.id;
  if (now === owner) return;
  owner = now;
  heard = new Map();
  asked = new Map();
});

/** What the server said, packed as in a place file. Read it with `readLinks`. */
export const heardLinks = (overtureId?: string) =>
  overtureId === undefined ? undefined : heard.get(overtureId);

/** Another number each time that links have come, for a screen to read them again. */
export const useHeard = () =>
  useSyncExternalStore(
    (hear) => {
      waiting.add(hear);
      return () => void waiting.delete(hear);
    },
    () => answers,
  );

/**
 * Asks for the links of all the places at an address, such as "/lists/ID". Call it once the places are
 * there, and don't wait for it. It never fails: an older server doesn't know the question.
 */
export async function hearLinks(
  path: string,
  places: Pick<PlaceInfo, "overtureId" | "position">[],
) {
  const ids = places.flatMap(({ overtureId, position }) =>
    overtureId && position ? [overtureId] : [],
  );
  const before = asked.get(path);
  if (ids.every((id) => before?.has(id))) return;
  const these = new Set(ids);
  asked.set(path, these);
  try {
    for (let from = 0; ;) {
      const answer = await ask("GET", `${path}/place-links?from=${from}`);
      if (!isRecord(answer)) return;
      if (isRecord(answer.links)) {
        for (const [id, links] of Object.entries(answer.links)) heard.set(id, links);
        answers++;
        for (const hear of waiting) hear();
      }
      // The server opens only a few files at a time.
      if (typeof answer.next !== "number" || answer.next <= from) return;
      from = answer.next;
    }
  } catch {
    // The next look at the list asks again.
    if (asked.get(path) === these) asked.delete(path);
  }
}
