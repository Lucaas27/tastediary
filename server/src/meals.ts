// A meal is a visit that its author shared with others who were there, by tagging them. Only people who both
// agreed to share meals can be tagged. The choice is the author's, visit by visit, and the rest of the diary
// stays private. See docs/adr/2026-12-27-tagging-someone-shares-the-meal.md.

import { Hono } from "hono";
import { hashOf } from "./keys.ts";
import { fieldsOf, forOthers, readRows } from "./list-entries.ts";
import { tell } from "./notices.ts";
import { faceFor, openPhoto, photosFor } from "./photo-checks.ts";
import { isAtMeal, maySeeMeal, maySeePart, sharesMeals } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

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
 * late does nothing. The last step gives whoever wasn't there before. Whoever said that they weren't there stays out for as long as the visit is there.
 */
export const fileMeals = (db: D1Database, personId: string, ids: Array<string>) =>
	[
		`DELETE FROM meal_people WHERE person_id = ?1 AND visit_id IN (SELECT value FROM json_each(?2))
			AND ((not_there = 0 AND (visit_id, other_id) NOT IN (${tagged}))
				OR EXISTS (SELECT 1 FROM diary WHERE diary.person_id = ?1
					AND diary.id = meal_people.visit_id AND diary.body IS NULL))`,
		`INSERT INTO meal_people (person_id, visit_id, other_id)
			SELECT DISTINCT ?1, visit_id, other_id FROM (${tagged}) WHERE true ON CONFLICT DO NOTHING
			RETURNING visit_id, other_id`,
	].map((sql) => db.prepare(sql).bind(personId, JSON.stringify(ids)));

const joining = (field: string) => `iif(json_type(diary.body, '$.joins') = 'object',
	diary.body ->> '$.joins.${field}', NULL)`;
/** Which meals person ?1's visits among ?2 say that they are part of, by the key that both have now. */
const joined = `SELECT diary.id AS visit_id, sharing.other_id AS author_id, ${joining("visit")} AS meal_id
	FROM diary JOIN sharing ON sharing.person_id = ?1 AND sharing.other_id = ${joining("person")}
		AND sharing.agreement = ${joining("agreement")}
	WHERE diary.person_id = ?1 AND diary.kind = 'visit' AND diary.body IS NOT NULL
		AND diary.id IN (SELECT value FROM json_each(?2))`;
/** Only while its author is still at that meal. After that it is a meal of its own again. */
const counts = `(other.taken_out = 0 AND EXISTS (SELECT 1 FROM meal_people AS seat
	WHERE seat.person_id = other.author_id AND seat.visit_id = other.meal_id
		AND seat.other_id = other.person_id AND seat.not_there = 0))`;
const isPart = (person: string, visit: string) => `EXISTS (SELECT 1 FROM meal_parts AS other
	WHERE other.person_id = ${person} AND other.visit_id = ${visit} AND ${counts})`;

/**
 * Notes which meals these visits are part of. A visit is a meal or a part of one, never both, so of two that
 * join each other the first wins. Whatever we took out stays out for as long as the visit is there.
 */
export const fileParts = (db: D1Database, personId: string, ids: Array<string>) =>
	[
		`DELETE FROM meal_parts WHERE person_id = ?1 AND visit_id IN (SELECT value FROM json_each(?2))
			AND ((taken_out = 0 AND (visit_id, author_id, meal_id) NOT IN (${joined}))
				OR EXISTS (SELECT 1 FROM diary WHERE diary.person_id = ?1
					AND diary.id = meal_parts.visit_id AND diary.body IS NULL))`,
		`INSERT INTO meal_parts (person_id, visit_id, author_id, meal_id)
			SELECT ?1, visit_id, author_id, meal_id FROM (${joined}) AS asked
			WHERE EXISTS (SELECT 1 FROM meal_people AS mine WHERE mine.person_id = asked.author_id
					AND mine.visit_id = asked.meal_id AND mine.other_id = ?1 AND mine.not_there = 0)
				AND NOT ${isPart("asked.author_id", "asked.meal_id")}
				AND NOT EXISTS (SELECT 1 FROM meal_parts AS other WHERE other.author_id = ?1
					AND other.meal_id = asked.visit_id AND ${counts})
			ON CONFLICT DO NOTHING`,
	].map((sql) => db.prepare(sql).bind(personId, JSON.stringify(ids)));

/**
 * Tells those who were just tagged. Only of a meal of the last few days, so that sharing earlier ones
 * together, or writing up an old one, makes no phone buzz.
 */
export async function tellGuests(env: Cloudflare.Env, personId: string, added: Array<unknown>) {
	const { results } = await env.DB.prepare(
		`SELECT visit_id AS visit, other_id AS guest, ${isPart("?1", "meal_people.visit_id")} AS isPart
		FROM meal_people
		JOIN diary ON diary.person_id = meal_people.person_id AND diary.id = visit_id
		WHERE meal_people.person_id = ?1 AND not_there = 0 AND ${sharesMeals("?1", "other_id")}
			AND (visit_id, other_id) IN (SELECT value ->> '$.visit_id', value ->> '$.other_id'
				FROM json_each(?2))
			AND date(diary.body ->> '$.visitedOn') BETWEEN date('now', '-2 days') AND date('now', '+1 day')`,
	)
		.bind(personId, JSON.stringify(added))
		.all<{ visit: string; guest: string; isPart: number }>();
	for (const { visit, guest, isPart: hasJoined } of results) {
		await tell(env, {
			kind: "meals",
			meal: visit,
			from: personId,
			to: guest,
			did: hasJoined ? "added to a visit with you" : "added a visit with you",
			// The app hides their score until then.
			...(!hasJoined && {
				asks: (name) => `Say how it was, and see what ${name} gave it.`,
			}),
			opens: { person: personId, visit },
		});
	}
}

/** Whether anyone sees the visit in `diary` because they were there. */
export const isAMeal = `(EXISTS (SELECT 1 FROM meal_people WHERE meal_people.person_id = diary.person_id
	AND meal_people.visit_id = diary.id AND meal_people.not_there = 0)
	OR ${isPart("diary.person_id", "diary.id")})`;

export const meals = new Hono<SignedIn>();
meals.use("/meals/*", noStore, signedIn);

const page = 100;
type Row = { person_id: string; id: string; body: string; photos: string; guests: string };
/** Everyone tagged in the meal in `diary`, and whether person ?1 may know who they are. */
const guestsOf = `(SELECT json_group_array(json_object('id', people.id, 'name', people.name,
		'photo', ${faceFor("?1")}, 'isNamed', ${isAtMeal}, 'isOut', guest.not_there)
		ORDER BY people.name COLLATE NOCASE, people.id)
	FROM meal_people AS guest JOIN people ON people.id = guest.other_id
	WHERE guest.person_id = diary.person_id AND guest.visit_id = diary.id) AS guests`;

/** The meals that others tagged this person in. The phone puts them in order. */
meals.get("/meals", async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT diary.person_id, diary.id, diary.body, ${photosFor("?1")} AS photos,
			NOT ${isPart("diary.person_id", "diary.id")} AS canJoin, ${guestsOf}
		FROM meal_people AS tag
		JOIN diary ON diary.person_id = tag.person_id AND diary.id = tag.visit_id
		WHERE tag.other_id = ?1 AND (tag.person_id, tag.visit_id) > (?2, ?3) AND ${maySeeMeal}
		ORDER BY tag.person_id, tag.visit_id LIMIT ${page}`,
	)
		.bind(c.get("personId"), c.req.query("person") ?? "", c.req.query("after") ?? "")
		.all<Row & { canJoin: number }>();
	const partsOf = await partsAt(c.env.DB, c.get("personId"), results);
	return c.json({
		meals: await Promise.all(
			results.map(async (row) => ({
				personId: row.person_id,
				id: row.id,
				body: { ...forGuests(row.body), photos: readRows(row.photos) },
				...(await tableOf(row)),
				parts: partsOf(row),
				// It may be part of a meal that this person can't see, and must not hear of.
				canJoin: row.canJoin === 1,
			})),
		),
		more: results.length === page,
	});
});

/**
 * The meals that this person tagged others in: who was there, and what they added. The phone has the
 * visits themselves.
 */
meals.get("/meals/mine", async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT diary.person_id, diary.id, diary.body, ${guestsOf} FROM diary
		WHERE diary.person_id = ?1 AND diary.body IS NOT NULL AND diary.id IN (
			SELECT DISTINCT visit_id FROM meal_people WHERE person_id = ?1 AND visit_id > ?2
			ORDER BY visit_id LIMIT ${page})
		ORDER BY diary.id`,
	)
		.bind(c.get("personId"), c.req.query("after") ?? "")
		.all<Omit<Row, "photos">>();
	const partsOf = await partsAt(c.env.DB, c.get("personId"), results);
	return c.json({
		meals: await Promise.all(
			results.map(async (row) => ({ id: row.id, ...(await tableOf(row)), parts: partsOf(row) })),
		),
		more: results.length === page,
	});
});

/** What others added to these meals, as person `viewer` may see it. Their own is in their diary. */
async function partsAt(db: D1Database, viewer: string, all: Array<Pick<Row, "person_id" | "id">>) {
	const { results } = await db
		.prepare(
			`SELECT filed.author_id, filed.meal_id, diary.person_id, diary.id, diary.body,
				${photosFor("?1")} AS photos
			FROM json_each(?2) AS meal
			JOIN meal_parts AS filed ON filed.author_id = meal.value ->> 0 AND filed.meal_id = meal.value ->> 1
			JOIN diary ON diary.person_id = filed.person_id AND diary.id = filed.visit_id
			WHERE diary.person_id <> ?1 AND ${maySeePart} ORDER BY filed.added_at, diary.person_id`,
		)
		.bind(viewer, JSON.stringify(all.map(({ person_id, id }) => [person_id, id])))
		.all<Omit<Row, "guests"> & { author_id: string; meal_id: string }>();
	return ({ person_id, id }: Pick<Row, "person_id" | "id">) =>
		results
			.filter(({ author_id, meal_id }) => author_id === person_id && meal_id === id)
			.map((part) => ({
				personId: part.person_id,
				id: part.id,
				body: { ...forGuests(part.body), photos: readRows(part.photos) },
			}));
}

type SentGuest = {
	id?: unknown;
	name?: unknown;
	photo?: unknown;
	isNamed?: unknown;
	isOut?: unknown;
};
/** Rows that the query above put into JSON. */
function guestsIn(text: string) {
	const rows = readRows(text);
	return (Array.isArray(rows) ? rows : []).map((row: unknown) => {
		const { id, name, photo, isNamed, isOut }: SentGuest = fieldsOf(row);
		return {
			id: String(id),
			name: typeof name === "string" ? name : null,
			photo: typeof photo === "string" ? photo : null,
			isNamed: isNamed === 1,
			isOut: isOut === 1,
		};
	});
}

/** Who was there: those who can be named, and how many more. */
async function tableOf({ body, guests }: Pick<Row, "body" | "guests">) {
	const there = guestsIn(guests);
	const named = there.filter(({ isNamed }) => isNamed);
	return {
		guests: await Promise.all(
			named.map(async ({ id: guest, name, photo }) => ({
				id: guest,
				name,
				// Changes with the photo, so a phone knows when to fetch it again.
				photo: photo && (await hashOf(photo)),
			})),
		),
		others: othersAt(
			body,
			new Set([...named, ...there.filter(({ isOut }) => isOut)].map((one) => one.id)),
		),
	};
}

/**
 * What those at a meal may see: what a list gives, and how its author rated each dish. Like `forOthers`, it
 * names what is shared. Never add a price, or a name from the visit: some people didn't agree to be here.
 */
export function forGuests(text: string) {
	const shared = forOthers(text, false);
	const { dishRatings }: { dishRatings?: unknown } = fieldsOf(JSON.parse(text));
	const dishes: Array<unknown> = Array.isArray(shared.dishes) ? shared.dishes : [];
	// An older app can take a dish off, and leaves its rating.
	const ratings = (Array.isArray(dishRatings) ? dishRatings : []).flatMap((one: unknown) => {
		const { dish, rating }: { dish?: unknown; rating?: unknown } = fieldsOf(one);
		return dishes.includes(dish) && typeof rating === "string" ? [{ dish, rating }] : [];
	});
	return { ...shared, dishRatings: ratings };
}

/** How many more were there, without the names of those whose IDs are in `known`. */
function othersAt(text: string, known: Set<unknown>) {
	const { people, sharedWith }: { people?: unknown; sharedWith?: unknown } = fieldsOf(
		JSON.parse(text),
	);
	const names = new Set(
		(Array.isArray(sharedWith) ? sharedWith : []).flatMap((tag: unknown) => {
			const { id, name }: { id?: unknown; name?: unknown } = fieldsOf(tag);
			return known.has(id) ? [name] : [];
		}),
	);
	return (Array.isArray(people) ? people : []).filter((name: unknown) => !names.has(name)).length;
}

meals.get("/meals/:person/:visit/photos/:photo", async (c) => {
	const { person, visit, photo } = c.req.param();
	const found = await c.env.DB.prepare(
		`SELECT 1 FROM diary WHERE diary.person_id = ?2 AND diary.id = ?3
			AND (${maySeeMeal} OR ${maySeePart})
			AND EXISTS (SELECT 1 FROM json_each(diary.body, '$.photos') WHERE value = ?4)`,
	)
		.bind(c.get("personId"), person, visit, photo)
		.first();
	const file =
		found &&
		(await openPhoto(c.env, c.get("personId"), { personId: person, visitId: visit, photo }));
	if (!file) {
		return c.json({ error: "no_photo" }, 404);
	}
	return c.body(file.body, 200, {
		"Content-Type": "image/jpeg",
		"X-Content-Type-Options": "nosniff",
	});
});

/**
 * They weren't there. It goes from their app, and its author can't tag them on that visit again. The same
 * for what others added to that meal, which may tag them too.
 */
meals.put("/meals/:person/:visit/not-there", async (c) => {
	const [first] = await c.env.DB.batch(
		[
			"UPDATE meal_people SET not_there = 1 WHERE person_id = ?1 AND visit_id = ?2 AND other_id = ?3",
			`UPDATE meal_people SET not_there = 1 WHERE other_id = ?3 AND (person_id, visit_id) IN (
				SELECT person_id, visit_id FROM meal_parts WHERE author_id = ?1 AND meal_id = ?2)
				AND EXISTS (SELECT 1 FROM meal_people AS mine
					WHERE mine.person_id = ?1 AND mine.visit_id = ?2 AND mine.other_id = ?3)`,
		].map((sql) =>
			c.env.DB.prepare(sql).bind(c.req.param("person"), c.req.param("visit"), c.get("personId")),
		),
	);
	return first?.meta.changes ? c.body(null, 204) : c.json({ error: "no_meal" }, 404);
});
