import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { exactKindOf } from "./exact-kind.ts";
import { fieldsOf, readRows } from "./list-entries.ts";
import { notTooMuch } from "./not-too-often.ts";
import { isReportedVisit, sharesMeals } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Finding the best of one dish with friends. Everyone keeps their own order, on the visits in their diary.
// Two people see each other's only once both chose the other for that dish, and only at each other's table.
// See docs/adr/2026-12-28-your-best-dish-is-kept-on-its-visits.md.

/** One person can choose this many others for a dish, and this many dishes. */
const mostPeople = 20;
const mostDishes = 50;
/** Of one person's order. Nobody reads further. */
const mostPlaces = 100;
/** As the app writes a group of dishes: "ramen", "fish_and_chips", "flat white". */
const isDish = (value: unknown): value is string =>
	typeof value === "string" && /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}_ ]{0,59}$/u.test(value);

/** Whether the one in `asked` chose person ?1 for a dish, and may still show them something. */
const choseMe = `asked.other_id = ?1 AND ${sharesMeals("?1", "asked.person_id")}`;
const at = "iif(best.type = 'object', best.value ->> '$.at', NULL)";
const placeIs = (field: string) => `diary.body ->> '$.place.${field}'`;

/**
 * The order of the one in `asked`, best first. Only where each place comes: never when they went, what
 * they had, a score or a price. Places added by hand could be somebody's home, and are left out like those
 * whose score they hide.
 */
const orderOf = `(SELECT json_group_array(json(place) ORDER BY at, overture_id) FROM (
	SELECT diary.body -> '$.place' AS place, min(${at}) AS at, ${placeIs("overtureId")} AS overture_id
	FROM diary, json_each(diary.body, '$.bests') AS best
	WHERE diary.person_id = asked.person_id AND diary.kind = 'visit'
		AND json_type(diary.body, '$.bests') = 'array'
		AND iif(best.type = 'object', best.value ->> '$.dish', NULL) = asked.dish
		AND typeof(${at}) IN ('integer', 'real')
		AND typeof(${placeIs("overtureId")}) = 'text' AND length(${placeIs("overtureId")}) BETWEEN 1 AND 100
		AND NOT EXISTS (SELECT 1 FROM hidden_scores WHERE hidden_scores.person_id = asked.person_id
			AND hidden_scores.overture_id = ${placeIs("overtureId")})
		AND NOT ${isReportedVisit("diary")}
	GROUP BY ${placeIs("overtureId")} ORDER BY at, overture_id LIMIT ${mostPlaces}))`;

export const bestDishes = new Hono<SignedIn>();

/**
 * Whom this person chose for each dish, and who chose them. Someone's order comes only when both did.
 * Until then it says only who asks, and for what.
 */
bestDishes.get("/best-dishes", noStore, signedIn, async (c) => {
	const [mine, theirs] = await c.env.DB.batch<{ dish: string; person: string; places?: string }>([
		c.env.DB.prepare(
			`SELECT dish, other_id AS person FROM best_with
			WHERE person_id = ?1 AND ${sharesMeals("?1", "other_id")} ORDER BY dish, added_at, other_id`,
		).bind(c.get("personId")),
		c.env.DB.prepare(
			`SELECT asked.dish, asked.person_id AS person, iif(EXISTS (SELECT 1 FROM best_with AS back
				WHERE back.person_id = ?1 AND back.other_id = asked.person_id AND back.dish = asked.dish),
				${orderOf}, NULL) AS places
			FROM best_with AS asked WHERE ${choseMe} ORDER BY asked.dish, asked.added_at, asked.person_id`,
		).bind(c.get("personId")),
	]);
	return c.json({
		mine: mine?.results ?? [],
		theirs: (theirs?.results ?? []).map(({ dish, person, places }) => ({
			dish,
			person,
			...(places && { places: placesIn(places) }),
		})),
	});
});

/** What someone else gets of a place. It names what is shared, so that nothing new slips in. */
function placesIn(text: string) {
	const rows = readRows(text);
	return (Array.isArray(rows) ? rows : []).map((place: unknown) => {
		const { overtureId, name, kind, exactKind, address, position }: SharedPlace = fieldsOf(place);
		return {
			overtureId,
			name,
			kind,
			exactKind: exactKindOf({ kind, exactKind }),
			address,
			position,
		};
	});
}
type SharedPlace = {
	overtureId?: unknown;
	name?: unknown;
	kind?: unknown;
	exactKind?: unknown;
	address?: unknown;
	position?: unknown;
};

/** Says who this person finds their best of a dish with, all of them at once. None stops it. */
bestDishes.put(
	"/best-dishes",
	noStore,
	signedIn,
	notTooMuch,
	bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: "too_large" }, 413) }),
	async (c) => {
		const sent: unknown = await c.req.json().catch(() => undefined);
		const { dish, people }: { dish?: unknown; people?: unknown } = fieldsOf(sent);
		if (
			!isDish(dish) ||
			!Array.isArray(people) ||
			people.length > mostPeople ||
			!people.every((id) => typeof id === "string" && id.length <= 100)
		) {
			return c.json({ error: "invalid_choice" }, 400);
		}
		const bound = [c.get("personId"), dish, JSON.stringify(people)];
		await c.env.DB.batch(
			[
				`DELETE FROM best_with WHERE person_id = ?1 AND dish = ?2
					AND other_id NOT IN (SELECT value FROM json_each(?3))`,
				`INSERT INTO best_with (person_id, dish, other_id)
				SELECT ?1, ?2, sharing.other_id FROM sharing WHERE sharing.person_id = ?1
					AND sharing.other_id IN (SELECT value FROM json_each(?3))
					AND ${sharesMeals("?1", "sharing.other_id")}
					AND (SELECT count(DISTINCT dish) FROM best_with
						WHERE person_id = ?1 AND dish <> ?2) < ${mostDishes}
				ON CONFLICT DO NOTHING`,
			].map((sql) => c.env.DB.prepare(sql).bind(...bound)),
		);
		return c.body(null, 204);
	},
);
