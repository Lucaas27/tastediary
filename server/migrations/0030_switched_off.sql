-- What we switched off on the page for reports. No row leaves a feature to its limits in
-- cloudflare.config.ts, so this can stop one and never start one that has none.
CREATE TABLE switched_off (
	feature TEXT PRIMARY KEY NOT NULL CHECK (feature IN ('voice', 'order')),
	since INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT, WITHOUT ROWID;
