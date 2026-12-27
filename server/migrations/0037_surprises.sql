-- Surprise dinners. Someone plans one and sends a link, and the guest opens it without an account. A
-- row goes seven days after the dinner, or with the planner's account. Times are whole seconds since 1970.
CREATE TABLE surprises (
	id TEXT PRIMARY KEY NOT NULL,
	planner_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	-- Only a hash of the code in the link is kept.
	code_hash TEXT NOT NULL UNIQUE,
	-- When dinner starts. Until then, nothing that the guest gets may say where it is.
	starts_at INTEGER NOT NULL,
	-- The plan in JSON: the guest's name, the place, the day, the time, where to meet and the clues.
	body TEXT NOT NULL,
	-- What the guest guessed, in JSON, under the number of the clue. Nobody can change one.
	guesses TEXT NOT NULL DEFAULT '{}'
) STRICT;
CREATE INDEX surprises_by_planner ON surprises (planner_id, starts_at);
CREATE INDEX surprises_by_start ON surprises (starts_at);
