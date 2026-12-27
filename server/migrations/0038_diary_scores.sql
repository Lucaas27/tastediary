-- For the averages that people share with each other, asked for by town. It holds all that is needed for
-- them, so a visit costs one row to read, and those to one place are already together.
CREATE INDEX diary_scores ON diary (
	person_id,
	body ->> '$.place.overtureId',
	body ->> '$.place.position.latitude',
	body ->> '$.place.position.longitude',
	body ->> '$.score'
) WHERE kind = 'visit';
