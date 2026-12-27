-- Lets us switch off surprise dinners too. SQLite can't change a CHECK, so the table is made again with
-- what is in it. It keeps its name and columns, so the code from before works with it.
CREATE TABLE switched_off_too (
	feature TEXT PRIMARY KEY NOT NULL CHECK (feature IN ('voice', 'order', 'surprises')),
	since INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT, WITHOUT ROWID;
INSERT INTO switched_off_too (feature, since) SELECT feature, since FROM switched_off;
DROP TABLE switched_off;
ALTER TABLE switched_off_too RENAME TO switched_off;
