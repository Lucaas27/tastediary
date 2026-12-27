import type { HiddenPhoto } from "./account";

// The photos of this person's own visits that the check flagged. No screen shows them, not even to
// their author, but their files stay: someone may look again and find that the check was wrong. The
// account knows them (`account.ts`), and the diary leaves them out (`places.ts`).

export type Flagged = Pick<HiddenPhoto, "id" | "asked" | "decided"> & { photo: string };

let flagged: Flagged[] = [];
const listeners = new Set<() => void>();

export const readFlagged = () => flagged;
export const isFlagged = (name: string) => flagged.some(({ photo }) => photo === name);
export const whenFlaggedChange = (listener: () => void) => void listeners.add(listener);

/** From the account's last answer. An older server doesn't say, and then there are none. */
export function setFlagged(next: Flagged[] = []) {
  if (JSON.stringify(next) === JSON.stringify(flagged)) return;
  flagged = next;
  for (const listener of listeners) listener();
}
