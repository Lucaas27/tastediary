-- When we last decided about a photo that a computer had flagged. Its author can ask us once, and we can
-- change our mind. It goes with the row, and another picture in its place starts again without it.
ALTER TABLE photo_checks ADD COLUMN decided_at INTEGER;
UPDATE photo_checks SET decided_at = (SELECT max(done_at) FROM safety_log
	WHERE about = photo_checks.id AND action IN ('show-photo', 'keep-hidden'));
