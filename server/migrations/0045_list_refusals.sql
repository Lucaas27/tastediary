-- Who said no to a list. For its owner they stay invited until the owner takes that back, or the owner would
-- learn of the no. They are here instead of in `list_people`, so that nothing that asks who is in a list, or
-- was asked to it, ever finds them.
CREATE TABLE list_refusals (
	list_id TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	PRIMARY KEY (list_id, person_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX list_refusals_by_person ON list_refusals (person_id);

-- However someone gets into the list, their no is over.
CREATE TRIGGER refusal_is_over AFTER INSERT ON list_people BEGIN
	DELETE FROM list_refusals WHERE list_id = new.list_id AND person_id = new.person_id;
END;
