-- Two people who both agreed to share scores. There is a row for each of them, made and deleted together.
CREATE TABLE sharing (
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	other_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	-- What `person_id` calls the other in their diary, as a JSON list. Only `person_id` gets it.
	names TEXT NOT NULL DEFAULT '[]',
	created_at INTEGER NOT NULL DEFAULT (unixepoch()),
	PRIMARY KEY (person_id, other_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX sharing_by_other ON sharing (other_id);

-- Invites to share, for one person, once. Only a hash of the code is kept.
CREATE TABLE sharing_links (
	code_hash TEXT PRIMARY KEY NOT NULL,
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	names TEXT NOT NULL DEFAULT '[]',
	expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX sharing_links_by_person ON sharing_links (person_id);

-- `person_id` asked `other_id`, who is in a list with them. After a no it stays for a while, so that
-- they can't ask again at once.
CREATE TABLE sharing_requests (
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	other_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	names TEXT NOT NULL DEFAULT '[]',
	created_at INTEGER NOT NULL DEFAULT (unixepoch()),
	declined_at INTEGER,
	-- Whoever asked took it back after a no. It no longer shows, but still counts.
	withdrawn INTEGER NOT NULL DEFAULT 0 CHECK (withdrawn IN (0, 1)),
	PRIMARY KEY (person_id, other_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX sharing_requests_by_other ON sharing_requests (other_id);

-- Real places whose score someone keeps from everyone they share scores with.
CREATE TABLE hidden_scores (
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	overture_id TEXT NOT NULL,
	PRIMARY KEY (person_id, overture_id)
) STRICT, WITHOUT ROWID;
