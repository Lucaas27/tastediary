import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

import type { Answer, Decision, Old, Reason, Tidied } from "./types.ts";

/** What we knew of a place when it was last cleaned. There is nothing about people in it. */
export type Remembered = {
  id: string;
  answer: Answer;
  reason: Reason;
  /** A worse answer that was said once, and counts when a later release says it again. */
  waiting?: { answer: Answer; reason: Reason; release: string };
  wasInRegister: boolean;
  /** Its last match in the register was a home. */
  wasHome?: boolean;
  /** The council of its last match in the register. */
  council?: string;
  /** Overture's releases in a row without it. */
  missing: number;
  firstRelease: string;
  lastRelease: string;
  place: Tidied;
  replaces: Old[];
};

export type Memory = {
  all(country: string): Map<string, Remembered>;
  /** Only the IDs, because all of it takes much room. */
  ids(country: string): Set<string>;
  /** Changes when anything that it holds of the country does. */
  fingerprint(country: string): string;
  /** The release that was saved last, so that running it again doesn't count twice. */
  lastRelease(country: string): string | undefined;
  /** Puts these in the place of everything it has of the country, all at once or not at all. */
  save(country: string, release: string, places: Remembered[]): void;
  close(): void;
};

export function openMemory(file: string): Memory {
  // Another country may be saving.
  const database = new DatabaseSync(file, { timeout: 60_000 });
  database.exec(`
    CREATE TABLE IF NOT EXISTS places (
      country TEXT NOT NULL, id TEXT NOT NULL, place TEXT NOT NULL, PRIMARY KEY (country, id)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS releases (country TEXT PRIMARY KEY, release TEXT NOT NULL);
  `);
  const select = database.prepare("SELECT place FROM places WHERE country = ?");
  const selectIds = database.prepare("SELECT id FROM places WHERE country = ?");
  const selectInOrder = database.prepare("SELECT place FROM places WHERE country = ? ORDER BY id");
  const selectRelease = database.prepare("SELECT release FROM releases WHERE country = ?");
  const clear = database.prepare("DELETE FROM places WHERE country = ?");
  const insert = database.prepare("INSERT INTO places VALUES (?, ?, ?)");
  const setRelease = database.prepare("INSERT OR REPLACE INTO releases VALUES (?, ?)");

  return {
    all(country) {
      const places = new Map<string, Remembered>();
      for (const row of select.iterate(country)) {
        const place = JSON.parse(row.place as string) as Remembered;
        places.set(place.id, place);
      }
      return places;
    },
    ids(country) {
      const ids = new Set<string>();
      for (const { id } of selectIds.iterate(country)) ids.add(id as string);
      return ids;
    },
    fingerprint(country) {
      const hash = createHash("sha256").update(`${this.lastRelease(country)}\n`);
      for (const { place } of selectInOrder.iterate(country)) hash.update(`${place as string}\n`);
      return hash.digest("hex");
    },
    lastRelease: (country) => selectRelease.get(country)?.release as string | undefined,
    save(country, release, places) {
      database.exec("BEGIN IMMEDIATE");
      try {
        clear.run(country);
        for (const place of places) insert.run(country, place.id, JSON.stringify(place));
        setRelease.run(country, release);
        database.exec("COMMIT");
      } catch (error) {
        // Some errors have ended the transaction already.
        if (database.isTransaction) database.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => database.close(),
  };
}

const rank: Record<Answer, number> = { removed: 0, search: 1, shown: 2 };

/**
 * These don't wait: the proof ones need no second look, and `gone-from-overture` has already waited for
 * two releases.
 */
const atOnce = new Set<Reason>([
  "overture-closed",
  "website-closed",
  "by-hand",
  "gone-from-overture",
]);

/**
 * The answer that goes out. A worse one than last time waits until a later release of Overture says it
 * with the same reason, so that one bad month can't empty a town. Only what both releases said counts:
 * after a wait for search only, removed confirms search only and waits again. Running a release again
 * changes nothing.
 */
export function settle(
  now: Decision,
  before: Remembered | undefined,
  release: string,
  isFirst: boolean,
): { decision: Decision; waiting?: Remembered["waiting"] } {
  const isWorse = before && rank[now.answer] < rank[before.answer];
  if (isFirst || !isWorse || atOnce.has(now.reason)) return { decision: now };
  let { answer, reason } = before;
  const { waiting } = before;
  if (waiting?.reason === now.reason && waiting.release < release) {
    if (rank[waiting.answer] <= rank[now.answer]) return { decision: now };
    // It waited for less than this: that much is now true.
    ({ answer, reason } = waiting);
  }
  return {
    decision: { answer, reason, sure: keptSureness(answer, reason, now.sure) },
    waiting: { answer: now.answer, reason: now.reason, release },
  };
}

/** The score has to fit the answer that a waiting place has. */
function keptSureness(answer: Answer, reason: Reason, sure: number) {
  if (answer !== "shown") return 0.4;
  return Math.max(sure, reason === "good-evidence" ? 0.9 : 0.5);
}
