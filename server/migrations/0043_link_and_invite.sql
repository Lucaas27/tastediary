-- One invite or request can be for a list too, which its sender owns. One yes then covers both. An older app
-- that says yes doesn't know of the list, and joins only the table.
ALTER TABLE sharing_links ADD COLUMN list_id TEXT REFERENCES lists (id) ON DELETE SET NULL;
CREATE INDEX sharing_links_by_list ON sharing_links (list_id);
ALTER TABLE sharing_requests ADD COLUMN list_id TEXT REFERENCES lists (id) ON DELETE SET NULL;
CREATE INDEX sharing_requests_by_list ON sharing_requests (list_id);
-- Whoever asked typed or scanned a code. They never hear whether it was anyone's, so this row never shows
-- to them.
ALTER TABLE sharing_requests ADD COLUMN by_code INTEGER NOT NULL DEFAULT 0 CHECK (by_code IN (0, 1));

-- How many codes someone tried today, right or wrong. Days are in UTC, since 1970.
CREATE TABLE code_tries (
	person_id TEXT PRIMARY KEY NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	day INTEGER NOT NULL,
	tries INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- Which account the names in someone's diary stand for, as a JSON list. Only `person_id` ever gets it, and
-- it shares nothing.
CREATE TABLE linked_names (
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	other_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	names TEXT NOT NULL,
	PRIMARY KEY (person_id, other_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX linked_names_by_other ON linked_names (other_id);
