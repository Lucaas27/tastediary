-- How often "Log a visit by voice" was used, so that its limits can be kept. Never what was said.
-- See `server/src/voice-limits.ts`.
CREATE TABLE voice_counts (
	-- Empty for everyone together.
	person_id TEXT REFERENCES people (id) ON DELETE CASCADE,
	-- A day such as '2026-12-26', where `used` is a number of times, or a month such as '2026-12',
	-- where it is millionths of a dollar. Both in UTC. Only days are kept for each person, and they are
	-- deleted once they are over.
	period TEXT NOT NULL,
	used INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX voice_counts_one ON voice_counts (coalesce(person_id, ''), period);
CREATE INDEX voice_counts_by_person ON voice_counts (person_id) WHERE person_id IS NOT NULL;
CREATE INDEX voice_counts_by_period ON voice_counts (period);

-- What we were emailed about, so that each comes once: 'day' and 'month' for a limit that is nearly
-- reached, 'credit' when nothing is left to pay with.
CREATE TABLE voice_alarms (
	what TEXT NOT NULL CHECK (what IN ('day', 'month', 'credit')),
	period TEXT NOT NULL,
	PRIMARY KEY (what, period)
) STRICT, WITHOUT ROWID;
