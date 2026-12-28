import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { itsExactKind } from "./exact-kind.ts";
import { notTooMuch } from "./not-too-often.ts";
import { sharesMeals } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// The three places someone scored highest, on their profile. They come from the whole diary, so only the
// people at their table see them. See docs/adr/2026-12-28-three-best-places-on-a-profile.md.

const longestPlace = 100;

const placeIs = (field: string) => `diary.body ->> '$.place.${field}'`;

/**
 * Whether person ?1 may see the three best places of the one in `people`: only at each other's table, which
 * a block or a suspension ends. Being in a list together or sharing only scores isn't enough. Null is someone
 * who never chose, and counts as on.
 */
const maySeeTopThree = `(people.id <> ?1 AND people.top_three IS NOT 0
	AND ${sharesMeals("?1", "people.id")})`;

/**
 * Only real places, because one added by hand could be somebody's home, and none with a hidden score. It
 * never says when they went or how often. The newest visit has the newest name and address. `json_patch`
 * leaves `exactKind` out when there is none.
 */
const bestPlaces = `SELECT (SELECT json_patch(json_object('overtureId', best.place, 'score', best.score, 'name', ${placeIs("name")},
		'kind', ${placeIs("kind")}, 'address', ${placeIs("address")}),
		json_object('exactKind', ${itsExactKind})) FROM diary
		WHERE diary.person_id = ?2 AND diary.kind = 'visit' AND ${placeIs("overtureId")} = best.place
		ORDER BY changed_at DESC, id LIMIT 1) AS place
	FROM people CROSS JOIN (
		SELECT ${placeIs("overtureId")} AS place, round(avg(diary.body ->> '$.score'), 1) AS score
		FROM diary INDEXED BY diary_scores
		WHERE diary.person_id = ?2 AND diary.kind = 'visit'
			AND typeof(diary.body ->> '$.score') IN ('integer', 'real')
			AND diary.body ->> '$.score' BETWEEN 1 AND 10
			AND typeof(${placeIs("overtureId")}) = 'text'
			AND length(${placeIs("overtureId")}) BETWEEN 1 AND ${longestPlace}
		GROUP BY ${placeIs("overtureId")}
		HAVING NOT EXISTS (SELECT 1 FROM hidden_scores WHERE hidden_scores.person_id = ?2
			AND hidden_scores.overture_id = ${placeIs("overtureId")})
		ORDER BY score DESC, place LIMIT 3) AS best
	WHERE people.id = ?2 AND ${maySeeTopThree}
	ORDER BY best.score DESC, best.place`;

export const topThree = new Hono<SignedIn>();
topThree.use(noStore);

/** The answer is the same empty one for whoever may not see them, so that it says nothing about why. */
topThree.get("/people/:person/top-three", signedIn, notTooMuch, async (c) => {
	const { results } = await c.env.DB.prepare(bestPlaces)
		.bind(c.get("personId"), c.req.param("person"))
		.all<{ place: string }>();
	return c.json({
		places: results.map(({ place }) => JSON.parse(place) as unknown),
	});
});

/**
 * `shown` turns them on or off for everyone. `told` says that someone has read that they show, so that no
 * phone of theirs says so again. It never undoes a no.
 */
topThree.put("/me/top-three", signedIn, bodyLimit({ maxSize: 1024 }), async (c) => {
	const sent: unknown = await c.req.json().catch(() => undefined);
	const { shown, told }: { shown?: unknown; told?: unknown } =
		typeof sent === "object" && sent !== null ? sent : {};
	if (typeof shown !== "boolean" && told !== true) {
		return c.json({ error: "invalid_choice" }, 400);
	}
	await (
		typeof shown === "boolean"
			? c.env.DB.prepare("UPDATE people SET top_three = ? WHERE id = ?").bind(
					Number(shown),
					c.get("personId"),
				)
			: c.env.DB.prepare("UPDATE people SET top_three = 1 WHERE id = ? AND top_three IS NULL").bind(
					c.get("personId"),
				)
	).run();
	return c.body(null, 204);
});
