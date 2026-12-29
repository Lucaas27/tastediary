-- Who someone finds their best of a dish with. `person_id` shows `other_id` their order of `dish`, once
-- `other_id` has a row the other way round. A row goes with the table they share, which has one for each
-- of the two. The order itself is on the visits, in the diary. See `src/best-dishes.ts`.
CREATE TABLE best_with (
	person_id TEXT NOT NULL,
	other_id TEXT NOT NULL,
	dish TEXT NOT NULL CHECK (length(dish) BETWEEN 1 AND 60),
	added_at INTEGER NOT NULL DEFAULT (unixepoch()),
	PRIMARY KEY (person_id, dish, other_id),
	FOREIGN KEY (person_id, other_id) REFERENCES sharing (person_id, other_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX best_with_by_other ON best_with (other_id, person_id);
CREATE INDEX best_with_by_both ON best_with (person_id, other_id);

-- Only the visits that say where a place comes, so that asking for an order doesn't read a whole diary.
CREATE INDEX diary_bests ON diary (person_id)
	WHERE kind = 'visit' AND json_type(body, '$.bests') = 'array';
