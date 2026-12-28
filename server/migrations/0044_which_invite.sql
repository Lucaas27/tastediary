-- The random ID that a phone gave its invite or request, so that it can tell which one got a yes. Only
-- whoever sent it ever gets it back, and only once both agreed. Without one, as from an older app, the
-- phone shares no visit by itself.
ALTER TABLE sharing_links ADD COLUMN invite_id TEXT;
ALTER TABLE sharing_requests ADD COLUMN invite_id TEXT;
-- The one of `person_id` that the other said yes to.
ALTER TABLE sharing ADD COLUMN invite_id TEXT;
