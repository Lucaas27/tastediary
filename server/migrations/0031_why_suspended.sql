-- Why we stopped someone, until when, and a note for ourselves. Only the owner's page shows them. They go
-- with the row, when it is lifted or when the account is deleted. Without an end it lasts until we lift it.
ALTER TABLE suspensions ADD COLUMN reason TEXT
	CHECK (reason IN ('child_in_danger', 'unkind', 'sexual_or_violent', 'spam', 'other'));
ALTER TABLE suspensions ADD COLUMN until INTEGER;
ALTER TABLE suspensions ADD COLUMN note TEXT CHECK (length(note) <= 500);
