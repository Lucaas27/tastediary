-- Visits that someone joined to a meal they were tagged in, so that everyone there sees one meal. It follows
-- `joins` in the diary row. See `server/src/meals.ts`.
CREATE TABLE meal_parts (
	person_id TEXT NOT NULL,
	visit_id TEXT NOT NULL,
	-- Whose meal it is, and which.
	author_id TEXT NOT NULL,
	meal_id TEXT NOT NULL,
	-- We took it out after a report. The row stays, so that changing the visit doesn't bring it back.
	taken_out INTEGER NOT NULL DEFAULT 0 CHECK (taken_out IN (0, 1)),
	added_at INTEGER NOT NULL DEFAULT (unixepoch()),
	PRIMARY KEY (person_id, visit_id),
	FOREIGN KEY (person_id, visit_id) REFERENCES diary (person_id, id) ON DELETE CASCADE,
	FOREIGN KEY (author_id, meal_id) REFERENCES diary (person_id, id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX meal_parts_by_meal ON meal_parts (author_id, meal_id, person_id, added_at);

-- Their photos are checked like those of any meal: see 0039.
CREATE TRIGGER part_added_checks AFTER INSERT ON meal_parts BEGIN
	INSERT INTO photo_checks (person_id, visit_id, photo, state)
	SELECT person_id, visit_id, photo,
		iif(EXISTS (SELECT 1 FROM photo_checking), 'waiting', 'old') FROM diary_photos
		WHERE person_id = new.person_id AND visit_id = new.visit_id
	ON CONFLICT (person_id, visit_id, photo) DO UPDATE
		SET state = excluded.state, since = unixepoch(), due_at = unixepoch()
		WHERE state = 'old' OR (state = 'waiting' AND due_at IS NULL);
END;
CREATE TRIGGER photo_added_to_part_checks AFTER INSERT ON diary_photos
	WHEN EXISTS (SELECT 1 FROM meal_parts WHERE person_id = new.person_id
		AND visit_id = new.visit_id AND taken_out = 0) BEGIN
	INSERT INTO photo_checks (person_id, visit_id, photo, state)
	VALUES (new.person_id, new.visit_id, new.photo,
		iif(EXISTS (SELECT 1 FROM photo_checking), 'waiting', 'old'))
	ON CONFLICT (person_id, visit_id, photo) DO NOTHING;
END;
