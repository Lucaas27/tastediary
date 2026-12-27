-- When each of our own jobs last went well, for the Health page.
CREATE TABLE job_runs (
	job TEXT PRIMARY KEY NOT NULL CHECK (job IN ('minute', 'daily')),
	ok_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- How often a notification wasn't sent, by day and by Apple's own short name for the problem. Nothing
-- about whose phone it was. Days are in UTC.
CREATE TABLE notice_problems (
	day TEXT NOT NULL,
	reason TEXT NOT NULL,
	times INTEGER NOT NULL DEFAULT 1,
	PRIMARY KEY (day, reason)
) STRICT, WITHOUT ROWID;

-- The free limits of Cloudflare that we were told about, once for each day or month.
CREATE TABLE usage_alarms (
	what TEXT NOT NULL,
	period TEXT NOT NULL,
	PRIMARY KEY (what, period)
) STRICT, WITHOUT ROWID;
