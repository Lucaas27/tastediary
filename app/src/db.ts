import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";

/** The diary. Nothing is here until it opened with every step below done, so that nothing can run
 * on one that is half ready, such as clearing the photos that no visit seems to use. */
export let db: SQLiteDatabase;

// Each entry moves the phone's database on by one version. Only ever add to the end:
// people's phones have already run the earlier ones.
const migrations = [
  `CREATE TABLE places (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE visits (
    id TEXT PRIMARY KEY NOT NULL,
    place_id TEXT NOT NULL REFERENCES places (id),
    visited_on TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
    would_go_back INTEGER CHECK (would_go_back IN (0, 1)),
    had TEXT,
    price_pence INTEGER CHECK (price_pence >= 0),
    note TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX visits_by_place ON visits (place_id);`,
  `CREATE TABLE wants (
    place_id TEXT PRIMARY KEY NOT NULL REFERENCES places (id),
    note TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`,
  `CREATE TABLE photos (
    file TEXT PRIMARY KEY NOT NULL,
    visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
    position INTEGER NOT NULL
  );
  CREATE INDEX photos_by_visit ON photos (visit_id);`,
  // Places saved before this, and places added by hand, have only some of these or none.
  `ALTER TABLE places ADD COLUMN overture_id TEXT;
  ALTER TABLE places ADD COLUMN address TEXT;
  ALTER TABLE places ADD COLUMN longitude REAL;
  ALTER TABLE places ADD COLUMN latitude REAL CHECK ((latitude IS NULL) = (longitude IS NULL));
  CREATE UNIQUE INDEX places_by_overture_id ON places (overture_id);`,
  // What someone had was one line of text. It becomes one dish, because splitting it would guess.
  `CREATE TABLE dishes (
    visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (visit_id, position)
  );
  CREATE TABLE companions (
    visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (visit_id, position)
  );
  INSERT INTO dishes (visit_id, position, name)
    SELECT id, 0, trim(had) FROM visits WHERE trim(had) <> '';
  ALTER TABLE visits DROP COLUMN had;`,
  // No longer used: which visits were in a copy saved by hand, before accounts replaced those.
  `ALTER TABLE visits ADD COLUMN in_copy INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE last_copy (id INTEGER PRIMARY KEY CHECK (id = 1), saved_on TEXT NOT NULL);`,
  // Choices that belong to this phone, such as light or dark.
  `CREATE TABLE settings (name TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`,
  // What an account doesn't have yet. It is kept even without one, so that signing in later sends
  // everything. A row whose visit or place to try is gone means it was deleted. See outbox.ts.
  `ALTER TABLE visits ADD COLUMN changed_at INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE wants ADD COLUMN changed_at INTEGER NOT NULL DEFAULT 0;
  UPDATE visits SET changed_at = coalesce(unixepoch(created_at) * 1000, 0);
  UPDATE wants SET changed_at = coalesce(unixepoch(created_at) * 1000, 0);
  CREATE TABLE unsent (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('visit', 'want')),
    changed_at INTEGER NOT NULL
  );
  INSERT INTO unsent (id, kind, changed_at) SELECT id, 'visit', changed_at FROM visits;
  INSERT OR IGNORE INTO unsent (id, kind, changed_at)
    SELECT CASE WHEN overture_id IS NULL
        THEN 'name:' || substr(lower(name), 1, 200) ELSE 'place:' || overture_id END,
      'want', changed_at
    FROM wants JOIN places ON places.id = wants.place_id;
  CREATE TABLE photo_jobs (
    file TEXT PRIMARY KEY NOT NULL,
    job TEXT NOT NULL CHECK (job IN ('send', 'fetch'))
  );
  INSERT INTO photo_jobs (file, job) SELECT file, 'send' FROM photos;
  CREATE TABLE account_here (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    person_id TEXT NOT NULL,
    seen INTEGER NOT NULL
  );`,
  // The server's last answers about lists, to show without signal. See lists.ts.
  // Which lists a visit or place to try is in, as a JSON list of IDs.
  `CREATE TABLE answers (path TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL);
  ALTER TABLE visits ADD COLUMN lists TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE wants ADD COLUMN lists TEXT NOT NULL DEFAULT '[]';`,
  // Before the step above, this phone passed over the lists of anything another phone had put in one.
  // Asking for everything once more brings them, or the next change here would take them away.
  `UPDATE account_here SET seen = 0;`,
  // Whether people in the visit's lists may read its note. Everything is asked for again, for the
  // same reason as above.
  `ALTER TABLE visits ADD COLUMN note_shared INTEGER NOT NULL DEFAULT 0
    CHECK (note_shared IN (0, 1));
  UPDATE account_here SET seen = 0;`,
  // What a newer version of the app said about it that this one doesn't know, as JSON. It is sent
  // back with the next change. See records.ts.
  `ALTER TABLE visits ADD COLUMN unknown TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE wants ADD COLUMN unknown TEXT NOT NULL DEFAULT '{}';`,
  // What this phone couldn't take from the account, to ask for again after an update: how much of
  // the account it had seen just before, and which version of the app tried. Everything is asked for
  // once more, because what was passed over until now was never written down. See outbox.ts.
  `CREATE TABLE unread (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL,
    since INTEGER NOT NULL,
    version TEXT NOT NULL
  );
  UPDATE account_here SET seen = 0;`,
  // Since when the account has said that it doesn't have a photo, and when it last said so. The phone
  // that took it may be lost, so this one stops waiting in the end. See outbox.ts.
  `ALTER TABLE photo_jobs ADD COLUMN missing_since INTEGER;
  ALTER TABLE photo_jobs ADD COLUMN asked_at INTEGER;`,
  // The web page where someone saw a place to try. Everything is asked for again, so that one saved
  // on another phone moves here from what this version didn't know.
  `ALTER TABLE wants ADD COLUMN link TEXT;
  UPDATE account_here SET seen = 0;`,
  // How each dish was, for its owner only. What a newer version said of it before this one could read
  // it moves out of `unknown`, or the next change here would take it away. Whatever isn't one of the
  // three is passed over. Everything is asked for again, for the same reason as above.
  `ALTER TABLE dishes ADD COLUMN rating TEXT CHECK (rating IN ('loved', 'ok', 'not-again'));
  UPDATE dishes SET rating = (
    SELECT json_extract(visits.unknown, one.fullkey || '.rating')
    FROM visits, json_each(visits.unknown, '$.dishRatings') AS one
    WHERE visits.id = dishes.visit_id
      AND json_extract(visits.unknown, one.fullkey || '.dish') = dishes.name
      AND json_extract(visits.unknown, one.fullkey || '.rating') IN ('loved', 'ok', 'not-again')
    LIMIT 1);
  UPDATE visits SET unknown = json_remove(unknown, '$.dishRatings');
  UPDATE account_here SET seen = 0;`,
  // The answers to "Would I go back?", which is no longer asked, go for good, also from a visit that
  // isn't saved yet. The server deletes its own, so no visit counts as changed: nothing is sent or
  // asked for again, and what waits to be sent still goes.
  `ALTER TABLE visits DROP COLUMN would_go_back;
  UPDATE settings SET value = json_remove(value, '$.visit.wouldGoBack')
    WHERE name = 'draft' AND json_valid(value);`,
  // Who a visit is shared with, because they were there, as JSON. See `SharedWith` in places.ts. What a
  // newer version said of it before this one could read it moves out of `unknown`, as dish ratings did.
  `ALTER TABLE visits ADD COLUMN shared_with TEXT NOT NULL DEFAULT '[]';
  UPDATE visits SET shared_with = json_extract(unknown, '$.sharedWith')
    WHERE json_type(unknown, '$.sharedWith') = 'array';
  UPDATE visits SET unknown = json_remove(unknown, '$.sharedWith');
  UPDATE account_here SET seen = 0;`,
  // Which meal a visit is part of, as JSON. See `Joins` in places.ts. It moves out of `unknown` in the
  // same way.
  `ALTER TABLE visits ADD COLUMN joins TEXT;
  UPDATE visits SET joins = json_extract(unknown, '$.joins')
    WHERE json_type(unknown, '$.joins') = 'object';
  UPDATE visits SET unknown = json_remove(unknown, '$.joins');
  UPDATE account_here SET seen = 0;`,
  // Whether a place's kind is known for sure. An older app, and older place files, called a sweet shop
  // "Bakery" and a juice bar "Coffee". What a newer version said of it, before this one could read it,
  // moves out of `unknown`: whatever the last thing changed there says. The pairs are as in exact-kind.ts.
  `ALTER TABLE places ADD COLUMN kind_checked INTEGER NOT NULL DEFAULT 0
    CHECK (kind_checked IN (0, 1));
  UPDATE places SET kind = said.exact, kind_checked = 1
    FROM (SELECT place_id, exact, max(changed_at) FROM (
        SELECT place_id, changed_at, json_extract(unknown, '$.place.exactKind') AS exact FROM visits
        UNION ALL
        SELECT place_id, changed_at, json_extract(unknown, '$.place.exactKind') FROM wants)
      WHERE exact IS NOT NULL GROUP BY place_id) AS said
    WHERE said.place_id = places.id AND (said.exact = places.kind
      OR (places.kind = 'Bakery' AND said.exact = 'Sweets and desserts')
      OR (places.kind = 'Coffee' AND said.exact = 'Drinks'));
  UPDATE visits SET unknown = json_remove(unknown, '$.place.exactKind');
  UPDATE wants SET unknown = json_remove(unknown, '$.place.exactKind');
  UPDATE account_here SET seen = 0;`,
  // The weekly reminder starts on, but not for someone who had turned every notification off by now, or
  // whose choice is damaged and may have been that. Without an account, surprise dinners had the only
  // switch there was. Later choices about the others say nothing about this one.
  `INSERT OR IGNORE INTO settings (name, value) SELECT 'weekly-reminder', 'off'
    WHERE EXISTS (SELECT 1 FROM settings WHERE name = 'notices' AND CASE WHEN json_valid(value)
        THEN coalesce(json_type(value, '$.invitations'), '') <> 'true'
          AND coalesce(json_type(value, '$.comments'), '') <> 'true'
          AND coalesce(json_type(value, '$.reactions'), '') <> 'true'
          AND coalesce(json_type(value, '$.meals'), '') <> 'true'
        ELSE 1 END)
      OR (EXISTS (SELECT 1 FROM settings WHERE name = 'surprise-alerts' AND value = 'off')
        AND NOT EXISTS (SELECT 1 FROM settings WHERE name = 'notices')
        AND NOT EXISTS (SELECT 1 FROM account_here));`,
  // The notification about each month starts on too, but not for someone whose weekly reminder is off. By
  // now that is whoever the step above turned it off for, or someone who said no to it themselves.
  `INSERT OR IGNORE INTO settings (name, value) SELECT 'monthly-recap', 'off'
    WHERE EXISTS (SELECT 1 FROM settings WHERE name = 'weekly-reminder' AND value = 'off');`,
  // "It's been a while" in Taste: the Monday of the week when it last showed a place, and whether someone
  // asked it to stop. The account never gets either. See been-a-while.ts.
  `ALTER TABLE places ADD COLUMN suggested_in TEXT;
  ALTER TABLE places ADD COLUMN not_suggested INTEGER NOT NULL DEFAULT 0
    CHECK (not_suggested IN (0, 1));`,
  // Where a visit's place comes among those with the same dish, as JSON. See `Best` in places.ts. It moves
  // out of `unknown` as the others did.
  `ALTER TABLE visits ADD COLUMN bests TEXT NOT NULL DEFAULT '[]';
  UPDATE visits SET bests = json_extract(unknown, '$.bests')
    WHERE json_type(unknown, '$.bests') = 'array';
  UPDATE visits SET unknown = json_remove(unknown, '$.bests');
  UPDATE account_here SET seen = 0;`,
];

/** The server takes no visit or place to try that names more. */
export const mostLists = 100;
/** Which lists something is in, as its row holds them. */
export const fromLists = (lists: string[] = []) =>
  JSON.stringify([...new Set(lists)].slice(-mostLists));
export const toLists = (column: string) => JSON.parse(column) as string[];

function open() {
  const opened = openDatabaseSync("tastediary.db");
  try {
    opened.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    const [current] = opened.getAllSync<{ user_version: number }>("PRAGMA user_version");
    migrations.slice(current?.user_version ?? 0).forEach((migration, index) => {
      const version = (current?.user_version ?? 0) + index + 1;
      opened.withTransactionSync(() => {
        opened.execSync(migration);
        opened.execSync(`PRAGMA user_version = ${version}`);
      });
    });
    return opened;
  } catch (error) {
    close(opened);
    throw error;
  }
}

function close(opened: SQLiteDatabase | undefined) {
  try {
    opened?.closeSync();
  } catch (error) {
    console.error(error);
  }
}

let problem: Error | undefined;
const readers: (() => void)[] = [];

/** What stopped the diary from opening, if anything did. The app then shows only that. */
export const startProblem = () => problem;

const attempt = (work: () => void) => {
  try {
    work();
  } catch (error) {
    console.error(error);
    problem = error instanceof Error ? error : new Error(String(error));
  }
};

/**
 * Opens the diary, and never throws, because this runs before there is a screen to say so on. What
 * can't be opened is left exactly as it is: it may be the only copy.
 */
export function openDiary() {
  problem = undefined;
  attempt(() => {
    close(db as SQLiteDatabase | undefined);
    db = open();
    for (const read of readers) read();
  });
}

/** Reads something from the diary once it is open, and again if it had to be opened again. */
export function whenOpen(read: () => void) {
  readers.push(read);
  if (!problem) attempt(read);
}

openDiary();

export const newId = () =>
  db.getAllSync<{ id: string }>("SELECT lower(hex(randomblob(16))) AS id")[0]!.id;
