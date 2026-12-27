// A meal is a visit that its author shared with others who were there, by tagging them. Only people who both
// agreed to share meals can be tagged. The choice is the author's, visit by visit, and the rest of the diary
// stays private. See docs/adr/2026-12-27-tagging-someone-shares-the-meal.md.

const mostTagged = 20;

/** What the phone wrote in one tag, or null when it isn't one. Anything can come from a phone. */
const inTag = (field: string) => `iif(tag.type = 'object', tag.value ->> '$.${field}', NULL)`;

/**
 * Who person ?1's visits among ?2 are shared with. A tag counts only with the key that both have now, so
 * that agreeing again doesn't bring old meals back. And only while its name is on the visit, because an
 * older app can take a name off, but knows nothing of the tag.
 */
const tagged = `SELECT diary.id AS visit_id, sharing.other_id
	FROM diary, json_each(diary.body, '$.sharedWith') AS tag
	JOIN sharing ON sharing.person_id = ?1 AND sharing.other_id = ${inTag("id")}
		AND sharing.agreement = ${inTag("agreement")}
	WHERE diary.person_id = ?1 AND diary.kind = 'visit' AND diary.body IS NOT NULL
		AND diary.id IN (SELECT value FROM json_each(?2))
		AND json_type(diary.body, '$.sharedWith') = 'array' AND tag.key < ${mostTagged}
		AND EXISTS (SELECT 1 FROM json_each(diary.body, '$.people') AS there
			WHERE there.value = ${inTag("name")})`;

/**
 * Notes who these visits are shared with now. It reads the diary as it was kept, so a change that came too
 * late does nothing. Whoever said that they weren't there stays out for as long as the visit is there.
 */
export const fileMeals = (db: D1Database, personId: string, ids: Array<string>) =>
	[
		`DELETE FROM meal_people WHERE person_id = ?1 AND visit_id IN (SELECT value FROM json_each(?2))
			AND ((not_there = 0 AND (visit_id, other_id) NOT IN (${tagged}))
				OR EXISTS (SELECT 1 FROM diary WHERE diary.person_id = ?1
					AND diary.id = meal_people.visit_id AND diary.body IS NULL))`,
		`INSERT INTO meal_people (person_id, visit_id, other_id)
			SELECT DISTINCT ?1, visit_id, other_id FROM (${tagged}) WHERE true ON CONFLICT DO NOTHING`,
	].map((sql) => db.prepare(sql).bind(personId, JSON.stringify(ids)));
