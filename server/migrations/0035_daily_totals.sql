-- How many people come back, and how much is used, for the Metrics page. Only numbers for a day, never
-- whose. The database counts by itself, because `sessions` keeps only the last day each device was used.
-- Days are in UTC, and weeks begin on Monday. A day can be below zero, because someone who came back on
-- Monday and left on Tuesday is taken off on Tuesday. The sum of a week is what counts.
--   came_back   people from before this week, on the day they first used the app in it
--   people      accounts from before this week, as they stood on this day
--   sharing     people in a list with someone else, as they stood on this day
--   voice, order   uses of each, once the day is over. Until then they are in their own tables
--   deleted     accounts that were deleted, without those that said no to the terms at the start
CREATE TABLE daily_totals (
	day TEXT NOT NULL,
	what TEXT NOT NULL CHECK (what IN ('came_back', 'people', 'sharing', 'voice', 'order', 'deleted')),
	total INTEGER NOT NULL,
	PRIMARY KEY (day, what)
) STRICT, WITHOUT ROWID;

-- The first day of the week of a time is unixepoch(time, 'unixepoch', 'start of day', 'weekday 0', '-6 days').
CREATE TRIGGER came_back AFTER UPDATE OF last_used_at ON sessions
WHEN OLD.last_used_at < unixepoch(NEW.last_used_at, 'unixepoch', 'start of day', 'weekday 0', '-6 days')
	AND EXISTS (SELECT 1 FROM people WHERE id = NEW.person_id AND created_at <
		unixepoch(NEW.last_used_at, 'unixepoch', 'start of day', 'weekday 0', '-6 days'))
	AND NOT EXISTS (SELECT 1 FROM sessions WHERE person_id = NEW.person_id AND key_hash <> NEW.key_hash
		AND last_used_at >= unixepoch(NEW.last_used_at, 'unixepoch', 'start of day', 'weekday 0', '-6 days'))
BEGIN
	INSERT INTO daily_totals (day, what, total) VALUES (date(NEW.last_used_at, 'unixepoch'), 'came_back', 1)
		ON CONFLICT (day, what) DO UPDATE SET total = total + 1;
END;
-- By signing in again.
CREATE TRIGGER came_back_anew AFTER INSERT ON sessions
WHEN EXISTS (SELECT 1 FROM people WHERE id = NEW.person_id AND created_at <
		unixepoch(NEW.last_used_at, 'unixepoch', 'start of day', 'weekday 0', '-6 days'))
	AND NOT EXISTS (SELECT 1 FROM sessions WHERE person_id = NEW.person_id AND key_hash <> NEW.key_hash
		AND last_used_at >= unixepoch(NEW.last_used_at, 'unixepoch', 'start of day', 'weekday 0', '-6 days'))
BEGIN
	INSERT INTO daily_totals (day, what, total) VALUES (date(NEW.last_used_at, 'unixepoch'), 'came_back', 1)
		ON CONFLICT (day, what) DO UPDATE SET total = total + 1;
END;
-- Someone who signs out is taken off, or signing in again would count them twice.
CREATE TRIGGER came_back_no_more BEFORE DELETE ON sessions
WHEN OLD.last_used_at >= unixepoch('now', 'start of day', 'weekday 0', '-6 days')
	AND EXISTS (SELECT 1 FROM people WHERE id = OLD.person_id
		AND created_at < unixepoch('now', 'start of day', 'weekday 0', '-6 days'))
	AND NOT EXISTS (SELECT 1 FROM sessions WHERE person_id = OLD.person_id AND key_hash <> OLD.key_hash
		AND last_used_at >= unixepoch('now', 'start of day', 'weekday 0', '-6 days'))
BEGIN
	INSERT INTO daily_totals (day, what, total) VALUES (date('now'), 'came_back', -1)
		ON CONFLICT (day, what) DO UPDATE SET total = total - 1;
END;
-- The same for a deleted account, whose row is gone by the time its sessions go.
CREATE TRIGGER came_back_deleted BEFORE DELETE ON people
WHEN OLD.created_at < unixepoch('now', 'start of day', 'weekday 0', '-6 days')
	AND EXISTS (SELECT 1 FROM sessions WHERE person_id = OLD.id
		AND last_used_at >= unixepoch('now', 'start of day', 'weekday 0', '-6 days'))
BEGIN
	INSERT INTO daily_totals (day, what, total) VALUES (date('now'), 'came_back', -1)
		ON CONFLICT (day, what) DO UPDATE SET total = total - 1;
END;
-- Whoever says no to the terms at the start has no name yet.
CREATE TRIGGER person_deleted AFTER DELETE ON people WHEN OLD.name IS NOT NULL
BEGIN
	INSERT INTO daily_totals (day, what, total) VALUES (date('now'), 'deleted', 1)
		ON CONFLICT (day, what) DO UPDATE SET total = total + 1;
END;

-- What everyone together used on a day, as it is let go of. What each person used goes for good.
CREATE TRIGGER voice_day_over AFTER DELETE ON voice_counts
WHEN OLD.person_id IS NULL AND length(OLD.period) = 10
BEGIN
	INSERT INTO daily_totals (day, what, total) VALUES (OLD.period, 'voice', OLD.used)
		ON CONFLICT (day, what) DO UPDATE SET total = total + excluded.total;
END;
CREATE TRIGGER order_day_over AFTER DELETE ON order_counts
WHEN OLD.person_id IS NULL AND length(OLD.period) = 10
BEGIN
	INSERT INTO daily_totals (day, what, total) VALUES (OLD.period, 'order', OLD.used)
		ON CONFLICT (day, what) DO UPDATE SET total = total + excluded.total;
END;

-- Those who already came back this week.
INSERT INTO daily_totals (day, what, total)
	SELECT date('now'), 'came_back', count(*) FROM people
	WHERE created_at < unixepoch('now', 'start of day', 'weekday 0', '-6 days')
		AND EXISTS (SELECT 1 FROM sessions WHERE person_id = people.id
			AND last_used_at >= unixepoch('now', 'start of day', 'weekday 0', '-6 days'));
