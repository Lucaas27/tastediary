-- Planned visits. Someone's own are saved here as their diary is, until they delete them. The phone makes
-- the ID, so two people could have the same one.
CREATE TABLE plans (
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	id TEXT NOT NULL,
	-- Whole seconds since 1970.
	starts_at INTEGER NOT NULL,
	-- The plan in JSON: the place, the day, the time, who with, and who sent it if someone else did.
	body TEXT NOT NULL,
	PRIMARY KEY (person_id, id)
) STRICT, WITHOUT ROWID;
-- What lets someone who was invited see one. Each time a link is shared, it is a new one, and only a hash
-- of its code is kept. All of them go with the plan.
CREATE TABLE plan_links (
	code_hash TEXT PRIMARY KEY NOT NULL,
	person_id TEXT NOT NULL,
	plan_id TEXT NOT NULL,
	FOREIGN KEY (person_id, plan_id) REFERENCES plans (person_id, id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX plan_links_by_plan ON plan_links (person_id, plan_id);
