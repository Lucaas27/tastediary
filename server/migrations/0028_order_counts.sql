-- How often "What should I order?" was used, so that its limits can be kept. Never what was on a menu, or
-- what someone likes. The same shape as `voice_counts`, for `server/src/ai-limits.ts`.
CREATE TABLE order_counts (
	-- Empty for everyone together.
	person_id TEXT REFERENCES people (id) ON DELETE CASCADE,
	-- A day such as '2026-12-26', where `used` is a number of times, or a month such as '2026-12',
	-- where it is millionths of a dollar. Both in UTC. Only days are kept for each person, and they are
	-- deleted once they are over.
	period TEXT NOT NULL,
	used INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX order_counts_one ON order_counts (coalesce(person_id, ''), period);
CREATE INDEX order_counts_by_person ON order_counts (person_id) WHERE person_id IS NOT NULL;
CREATE INDEX order_counts_by_period ON order_counts (period);

-- What we were emailed about, so that each comes once, as in `voice_alarms`.
CREATE TABLE order_alarms (
	what TEXT NOT NULL CHECK (what IN ('day', 'month', 'credit')),
	period TEXT NOT NULL,
	PRIMARY KEY (what, period)
) STRICT, WITHOUT ROWID;
