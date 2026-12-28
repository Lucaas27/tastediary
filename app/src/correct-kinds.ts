import { db } from "./db";
import { mayBeNewer, readKind } from "./exact-kind";
import { accountHere } from "./outbox";
import { changeKinds, type Kind } from "./places";
import { type PlaceRow, squareAt } from "./squares";

// A place saved before the app knew every kind is called what our files called it then: a sweet shop is
// "Bakery". Newer files say which it really is, and that corrects it once. A kind that someone picked, or
// that a phone with this version already knew, is never touched.

/**
 * After the update, the account is read once more, and may say that someone picked a kind on another
 * phone. Until then nothing is corrected, because the correction would be the later change.
 */
export const mustWait = () => accountHere()?.seen === 0;

/** Corrects the saved places that are in these rows of a place file. Says how many it changed. */
export function correctKinds(rows: PlaceRow[]): number {
  if (mustWait()) return 0;
  const newer = new Map<string, { said: string; kind: Kind }>();
  for (const [id, , said, , , , , , exactKind] of rows) {
    const kind = readKind({ kind: said, exactKind });
    if (kind && kind !== said) newer.set(id, { said, kind });
  }
  if (newer.size === 0) return 0;
  const saved = db.getAllSync<{ id: string; kind: string; overture_id: string }>(
    `SELECT id, kind, overture_id FROM places
     WHERE kind_checked = 0 AND overture_id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify([...newer.keys()])],
  );
  const changes = saved.flatMap(({ id, kind, overture_id }) => {
    const one = newer.get(overture_id)!;
    return kind === one.said ? [{ id, kind: one.kind }] : [];
  });
  changeKinds(changes);
  return changes.length;
}

/** The map squares with a saved place that a newer kind may suit. */
export function squaresUnsure(): string[] {
  const saved = db.getAllSync<{ kind: Kind; longitude: number; latitude: number }>(
    `SELECT kind, longitude, latitude FROM places
     WHERE kind_checked = 0 AND overture_id IS NOT NULL AND longitude IS NOT NULL`,
  );
  return [...new Set(saved.filter(({ kind }) => mayBeNewer(kind)).map(squareAt))];
}
