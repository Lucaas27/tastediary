-- The version of the app that a device last used, to know which are still out there. Empty until it next
-- connects, and for versions up to 1.23, which don't say. It goes with the session.
ALTER TABLE sessions ADD COLUMN app_version TEXT;
