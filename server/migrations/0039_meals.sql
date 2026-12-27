-- Sharing meals is a yes of its own, on top of sharing scores. `meals` is the yes of `person_id`. Everyone
-- who shared scores before this is asked again.
ALTER TABLE sharing ADD COLUMN meals INTEGER NOT NULL DEFAULT 0 CHECK (meals IN (0, 1));
-- Made when both have said yes, and the same for both. A tag names it, so that one from before they
-- stopped sharing means nothing when they agree again.
ALTER TABLE sharing ADD COLUMN agreement TEXT;
ALTER TABLE sharing_links ADD COLUMN meals INTEGER NOT NULL DEFAULT 0 CHECK (meals IN (0, 1));
ALTER TABLE sharing_requests ADD COLUMN meals INTEGER NOT NULL DEFAULT 0 CHECK (meals IN (0, 1));

-- Who a visit is shared with, because they were there. It follows `sharedWith` in the diary row. See
-- `server/src/meals.ts`.
CREATE TABLE meal_people (
	person_id TEXT NOT NULL,
	visit_id TEXT NOT NULL,
	other_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	-- They said that they weren't there. The row stays, so that changing the visit doesn't add them again.
	not_there INTEGER NOT NULL DEFAULT 0 CHECK (not_there IN (0, 1)),
	added_at INTEGER NOT NULL DEFAULT (unixepoch()),
	PRIMARY KEY (person_id, visit_id, other_id),
	FOREIGN KEY (person_id, visit_id) REFERENCES diary (person_id, id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX meal_people_by_other ON meal_people (other_id, person_id, visit_id);

-- Whether a phone wants to hear of meals. Older apps never say so.
ALTER TABLE devices ADD COLUMN meals INTEGER NOT NULL DEFAULT 0 CHECK (meals IN (0, 1));

-- Photos of a meal are checked like those in a list: see 0024.
CREATE TRIGGER meal_added_checks AFTER INSERT ON meal_people WHEN new.not_there = 0 BEGIN
	INSERT INTO photo_checks (person_id, visit_id, photo, state)
	SELECT person_id, visit_id, photo,
		iif(EXISTS (SELECT 1 FROM photo_checking), 'waiting', 'old') FROM diary_photos
		WHERE person_id = new.person_id AND visit_id = new.visit_id
	ON CONFLICT (person_id, visit_id, photo) DO UPDATE
		SET state = excluded.state, since = unixepoch(), due_at = unixepoch()
		WHERE state = 'old' OR (state = 'waiting' AND due_at IS NULL);
END;
CREATE TRIGGER photo_added_to_meal_checks AFTER INSERT ON diary_photos
	WHEN EXISTS (SELECT 1 FROM meal_people WHERE person_id = new.person_id
		AND visit_id = new.visit_id AND not_there = 0) BEGIN
	INSERT INTO photo_checks (person_id, visit_id, photo, state)
	VALUES (new.person_id, new.visit_id, new.photo,
		iif(EXISTS (SELECT 1 FROM photo_checking), 'waiting', 'old'))
	ON CONFLICT (person_id, visit_id, photo) DO NOTHING;
END;
