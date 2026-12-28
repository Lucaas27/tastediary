import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { written } from "./account-code.ts";
import { hashOf, newKey } from "./keys.ts";
import { shareAList } from "./lists.ts";
import { askedFrom, nearFrom } from "./near.ts";
import { notTooMuch, notTooOften } from "./not-too-often.ts";
import { faceFor } from "./photo-checks.ts";
import { areApart, endMeals, endParts, isSuspended, sharesWith } from "./safety.ts";
import { aDay, noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Two people agree, once, to share scores. One asks, by an invite or a request, and the other says yes.
// Sharing meals too takes another yes from each, which newer apps send with the first.
// Either can stop. What they then see of each other must use `sharesWith` in `safety.ts`.

const mostPeople = 20;
/** Invites and requests that wait, counted together. */
const mostWaiting = 20;
const linkLasts = 14 * aDay;
const noLasts = 30 * aDay;
const mostNames = 20;
const longestName = 100;
const longestPlace = 100;
const mostHidden = 1000;

const placeIs = (field: string) => `diary.body ->> '$.place.${field}'`;

// These say no more than that it can't be done, so that nobody learns who has an account.
const noInvitation = (c: Context) => c.json({ error: "no_invitation" }, 404);
const noPerson = (c: Context) => c.json({ error: "no_person" }, 404);
const tooManyPeople = (c: Context) => c.json({ error: "too_many_people" }, 409);
const tooManyInvites = (c: Context) => c.json({ error: "too_many_invites" }, 409);
const invalidNames = (c: Context) => c.json({ error: "invalid_names" }, 400);

/** Whether the person in `who` can share with one more. */
const hasRoom = (who: string) =>
	`(SELECT count(*) FROM sharing AS theirs WHERE theirs.person_id = ${who}) < ${mostPeople}`;

/** Whether a request still counts: nobody has answered, or the no isn't old enough. */
const stillCounts = `(declined_at IS NULL OR declined_at > unixepoch() - ${noLasts})`;

/** Whether person ?1 can have one more invite or request waiting. */
const canAsk = `(SELECT count(*) FROM sharing_links WHERE person_id = ?1 AND expires_at > unixepoch())
	+ (SELECT count(*) FROM sharing_requests WHERE person_id = ?1 AND ${stillCounts}) < ${mostWaiting}`;

const openLink = `FROM sharing_links WHERE code_hash = ?1 AND expires_at > unixepoch()
	AND NOT ${isSuspended("sharing_links.person_id")}`;
const openRequest =
	"FROM sharing_requests WHERE person_id = ?1 AND other_id = ?2 AND declined_at IS NULL";

/**
 * Makes both rows at once, or neither. `asked` finds the one who asked, by ?1. Person ?2 says yes, and
 * calls them ?3. Whether that yes is about meals too is ?4.
 */
const shareBoth = (asked: string) => `INSERT INTO sharing (person_id, other_id, names, meals)
	WITH asker AS (SELECT person_id, names, meals ${asked})
	SELECT person_id, ?2, names, meals FROM asker WHERE ${isAllowed}
	UNION ALL SELECT ?2, person_id, ?3, ?4 FROM asker WHERE ${isAllowed}
	ON CONFLICT DO NOTHING`;
const isAllowed = `person_id <> ?2 AND NOT ${areApart("asker.person_id", "?2")}
	AND ${hasRoom("asker.person_id")} AND ${hasRoom("?2")}`;

/** Between ?1 and ?2, whoever asked, once they share. */
const clearRequests = `DELETE FROM sharing_requests
	WHERE ((person_id = ?1 AND other_id = ?2) OR (person_id = ?2 AND other_id = ?1))
		AND EXISTS (SELECT 1 FROM sharing WHERE sharing.person_id = ?1 AND sharing.other_id = ?2)`;

/** Person ?1 says yes to meals with ?2. It does nothing unless they share scores. */
const sayYesToMeals = `UPDATE sharing SET meals = 1 WHERE person_id = ?1 AND other_id = ?2
	AND NOT ${areApart("?1", "?2")}`;

/** Gives ?1 and ?2 the key ?3 once both said yes to meals. The one they have stays. */
const agreeOnMeals = `UPDATE sharing SET agreement = ?3
	WHERE ((person_id = ?1 AND other_id = ?2) OR (person_id = ?2 AND other_id = ?1))
		AND agreement IS NULL
		AND (SELECT count(*) FROM sharing AS yes WHERE yes.meals = 1
			AND ((yes.person_id = ?1 AND yes.other_id = ?2)
				OR (yes.person_id = ?2 AND yes.other_id = ?1))) = 2`;

export const sharing = new Hono<SignedIn>();
sharing.use(noStore);

const smallBody = bodyLimit({ maxSize: 8 * 1024 });

type Sent = { names?: unknown; meals?: unknown; code?: unknown; place?: unknown; hidden?: unknown };

async function bodyOf(c: Context): Promise<Sent> {
	const sent: unknown = await c.req.json().catch(() => undefined);
	return typeof sent === "object" && sent !== null ? { ...sent } : {};
}

/** What someone calls the other in their diary, as we store it. */
function namesFrom({ names }: Sent) {
	if (!Array.isArray(names) || names.length > mostNames) {
		return undefined;
	}
	const tidy = names.map((name: unknown) => (typeof name === "string" ? name.trim() : ""));
	return tidy.every((name) => name !== "" && name.length <= longestName)
		? JSON.stringify([...new Set(tidy)])
		: undefined;
}

/** Whether a yes is about meals too. An app from before that says nothing. */
const mealsFrom = ({ meals }: Sent) => (meals === true ? 1 : 0);

/** The code comes in the body, because an address can be recorded on its way here. */
const codeFrom = ({ code }: Sent) => hashOf(typeof code === "string" ? code : "");

/** Who an invite is from. It works before signing in, because the invite itself is the proof. */
sharing.post("/sharing/look", notTooOften, smallBody, async (c) => {
	const found = await c.env.DB.prepare(
		`SELECT (SELECT name FROM people WHERE id = person_id) AS "from", meals ${openLink}`,
	)
		.bind(await codeFrom(await bodyOf(c)))
		.first<{ from: string | null; meals: number }>();
	return found ? c.json({ from: found.from, meals: found.meals === 1 }) : noInvitation(c);
});

// Everything below needs an account. Keep `look` above this.
sharing.use("/sharing/*", signedIn, notTooMuch);

type Row = Record<string, string | number | null>;

const withFace = async ({ id, name, code, photo }: Row) => ({
	id,
	name,
	code: written(code),
	// Changes with the photo, so a phone knows when to fetch it again.
	photo: typeof photo === "string" ? await hashOf(photo) : null,
});

/** The names that `namesFrom` made. */
function namesIn(stored: string) {
	const names: unknown = JSON.parse(stored);
	return Array.isArray(names) ? names.filter((name: unknown) => typeof name === "string") : [];
}

/** Everyone this person shares with, who waits for an answer, and what they hide. */
sharing.get("/sharing", async (c) => {
	const someone = `people.id, people.name, people.code, ${faceFor("?1")} AS photo`;
	const [people, requests, asked, links, hidden] = await c.env.DB.batch<Row>(
		[
			`SELECT ${someone}, names, meals, agreement, (SELECT meals FROM sharing AS theirs
				WHERE theirs.person_id = people.id AND theirs.other_id = ?1) AS their_meals
			FROM sharing JOIN people ON people.id = other_id
			WHERE person_id = ?1 AND NOT ${areApart("?1", "other_id")}
			ORDER BY people.name COLLATE NOCASE, people.id`,
			`SELECT ${someone}, meals FROM sharing_requests JOIN people ON people.id = person_id
			WHERE other_id = ?1 AND declined_at IS NULL AND NOT ${areApart("?1", "person_id")}
			ORDER BY sharing_requests.created_at, people.id`,
			// One that got a no is still here, so that nobody is told of it.
			`SELECT people.id, people.name FROM sharing_requests JOIN people ON people.id = other_id
			WHERE person_id = ?1 AND ${stillCounts} AND withdrawn = 0
				AND NOT ${areApart("?1", "other_id")}
			ORDER BY sharing_requests.created_at, people.id`,
			`SELECT count(*) AS links FROM sharing_links
			WHERE person_id = ?1 AND expires_at > unixepoch()`,
			"SELECT overture_id FROM hidden_scores WHERE person_id = ?1 ORDER BY overture_id",
		].map((sql) => c.env.DB.prepare(sql).bind(c.get("personId"))),
	);
	return c.json({
		people: await Promise.all(
			(people?.results ?? []).map(async (row) => ({
				...(await withFace(row)),
				names: namesIn(String(row.names)),
				meals: { mine: row.meals === 1, theirs: row.their_meals === 1 },
				agreement: row.agreement,
			})),
		),
		requests: await Promise.all(
			(requests?.results ?? []).map(async (row) => ({
				...(await withFace(row)),
				meals: row.meals === 1,
			})),
		),
		asked: asked?.results ?? [],
		links: links?.results[0]?.links ?? 0,
		hidden: (hidden?.results ?? []).map((row) => row.overture_id),
	});
});

/** An invite for one person. It can be sent, or shown as a code to scan. */
sharing.post("/sharing/links", smallBody, async (c) => {
	const body = await bodyOf(c);
	const names = namesFrom(body);
	if (!names) {
		return invalidNames(c);
	}
	const code = newKey();
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO sharing_links (code_hash, person_id, names, meals, expires_at)
		SELECT ?2, ?1, ?3, ?4, unixepoch() + ${linkLasts} WHERE ${canAsk}`,
	)
		.bind(c.get("personId"), await hashOf(code), names, mealsFrom(body))
		.run();
	return meta.changes ? c.json({ code }) : tooManyInvites(c);
});

/** Stops every invite that nobody has used, and every request that nobody has answered. */
sharing.delete("/sharing/links", async (c) => {
	await c.env.DB.batch(
		[
			"DELETE FROM sharing_links WHERE person_id = ?",
			"DELETE FROM sharing_requests WHERE person_id = ? AND declined_at IS NULL",
			// Those left got a no. Showing only them would say so.
			"UPDATE sharing_requests SET withdrawn = 1 WHERE person_id = ?",
		].map((sql) => c.env.DB.prepare(sql).bind(c.get("personId"))),
	);
	return c.body(null, 204);
});

/**
 * Person `me`, who shares scores with `other` already, says yes to meals with the invite `code`. If the
 * invite isn't about meals, or they share those too, it still works for someone else.
 */
const addMeals = (db: D1Database, code: string, me: string, other: string) =>
	db.batch([
		db.prepare(sayYesToMeals).bind(me, other),
		db
			.prepare(
				`UPDATE sharing SET meals = 1 WHERE person_id = ?3 AND other_id = ?2
				AND EXISTS (SELECT 1 ${openLink} AND person_id = ?3 AND meals = 1)`,
			)
			.bind(code, me, other),
		db
			.prepare(
				`DELETE FROM sharing_links WHERE code_hash = ?1 AND meals = 1 AND EXISTS (SELECT 1 FROM sharing
				WHERE sharing.person_id = ?3 AND sharing.other_id = ?2 AND agreement IS NULL)`,
			)
			.bind(code, me, other),
		db.prepare(agreeOnMeals).bind(other, me, newKey()),
	]);

/** Says yes to an invite, and gives the ID of whoever sent it. */
sharing.post("/sharing/join", notTooOften, smallBody, async (c) => {
	const body = await bodyOf(c);
	const names = namesFrom(body);
	if (!names) {
		return invalidNames(c);
	}
	const me = c.get("personId");
	const code = await codeFrom(body);
	const other = await c.env.DB.prepare(
		`SELECT person_id ${openLink} AND NOT ${areApart("?2", "sharing_links.person_id")}`,
	)
		.bind(code, me)
		.first<string>("person_id");
	if (!other) {
		return noInvitation(c);
	}
	if (other === me) {
		return c.json({ error: "own_invitation" }, 409);
	}
	if (await areSharing(c.env.DB, me, other)) {
		if (mealsFrom(body)) {
			await addMeals(c.env.DB, code, me, other);
		}
		return c.json({ id: other });
	}
	// One step, so that of two people with the same invite only the first gets in. It goes only if it
	// was used, which leaves it working when either has no room.
	const [made] = await c.env.DB.batch([
		c.env.DB.prepare(shareBoth(openLink)).bind(code, me, names, mealsFrom(body)),
		c.env.DB.prepare(
			`DELETE FROM sharing_links WHERE code_hash = ?1 AND EXISTS (SELECT 1 FROM sharing
			WHERE sharing.person_id = sharing_links.person_id AND sharing.other_id = ?2)`,
		).bind(code, me),
		c.env.DB.prepare(clearRequests).bind(other, me),
		c.env.DB.prepare(agreeOnMeals).bind(other, me, newKey()),
	]);
	// Without a change, a second tap may have come just after the first.
	if (made?.meta.changes || (await areSharing(c.env.DB, me, other))) {
		return c.json({ id: other });
	}
	const isLeft = await c.env.DB.prepare(`SELECT 1 ${openLink}`).bind(code).first();
	return isLeft ? tooManyPeople(c) : noInvitation(c);
});

/** Asks someone in a list with them. Nobody else can be found this way. */
sharing.put("/sharing/requests/:person", smallBody, async (c) => {
	const [me, other] = [c.get("personId"), c.req.param("person")];
	const body = await bodyOf(c);
	const names = namesFrom(body);
	if (!names) {
		return invalidNames(c);
	}
	if (me === other || !(await shareAList(c.env.DB, me, other))) {
		return noPerson(c);
	}
	// If the other one asked too, that is two times yes. All in one step, so that it also works when both
	// ask at once, and nothing is left waiting between two who share or are blocked by now.
	const [, , asked] = await c.env.DB.batch([
		c.env.DB.prepare(
			`DELETE FROM sharing_requests WHERE person_id = ?1 AND other_id = ?2 AND NOT ${stillCounts}`,
		).bind(me, other),
		c.env.DB.prepare(shareBoth(openRequest)).bind(other, me, names, mealsFrom(body)),
		c.env.DB.prepare(
			`INSERT INTO sharing_requests (person_id, other_id, names, meals) SELECT ?1, ?2, ?3, ?4
			WHERE ${canAsk} AND NOT ${areApart("?1", "?2")}
				AND NOT EXISTS (SELECT 1 FROM sharing WHERE person_id = ?1 AND other_id = ?2)
				AND NOT EXISTS (SELECT 1 FROM sharing_requests
					WHERE person_id = ?2 AND other_id = ?1 AND declined_at IS NULL)
			ON CONFLICT DO NOTHING`,
		).bind(me, other, names, mealsFrom(body)),
		c.env.DB.prepare(clearRequests).bind(other, me),
		// They may share scores already.
		...(mealsFrom(body) ? [c.env.DB.prepare(sayYesToMeals).bind(me, other)] : []),
		c.env.DB.prepare(agreeOnMeals).bind(other, me, newKey()),
	]);
	if (asked?.meta.changes || (await areSharing(c.env.DB, me, other))) {
		return c.body(null, 204);
	}
	if (await isAskedBy(c, other)) {
		return tooManyPeople(c);
	}
	const isWaiting = await c.env.DB.prepare(
		"SELECT 1 FROM sharing_requests WHERE person_id = ? AND other_id = ?",
	)
		.bind(me, other)
		.first();
	return isWaiting ? c.json({ error: "asked_already" }, 409) : tooManyInvites(c);
});

const isAskedBy = (c: Context<SignedIn>, other: string) =>
	c.env.DB.prepare(`SELECT 1 ${openRequest} AND NOT ${areApart("?1", "?2")}`)
		.bind(other, c.get("personId"))
		.first();

/** Says yes to a request. Saying it twice, or again after a lost answer, is still yes. */
sharing.post("/sharing/requests/:person/yes", smallBody, async (c) => {
	const [me, other] = [c.get("personId"), c.req.param("person")];
	const body = await bodyOf(c);
	const names = namesFrom(body);
	if (!names) {
		return invalidNames(c);
	}
	await c.env.DB.batch([
		c.env.DB.prepare(shareBoth(openRequest)).bind(other, me, names, mealsFrom(body)),
		c.env.DB.prepare(clearRequests).bind(other, me),
		// They may share scores already.
		...(mealsFrom(body) ? [c.env.DB.prepare(sayYesToMeals).bind(me, other)] : []),
		c.env.DB.prepare(agreeOnMeals).bind(other, me, newKey()),
	]);
	if (await areSharing(c.env.DB, me, other)) {
		return c.body(null, 204);
	}
	return (await isAskedBy(c, other)) ? tooManyPeople(c) : noPerson(c);
});

/** Says no. Whoever asked isn't told. */
sharing.delete("/sharing/requests/:person", async (c) => {
	await c.env.DB.prepare(
		`UPDATE sharing_requests SET declined_at = unixepoch()
		WHERE person_id = ? AND other_id = ? AND declined_at IS NULL`,
	)
		.bind(c.req.param("person"), c.get("personId"))
		.run();
	return c.body(null, 204);
});

/** Changes which names in this person's diary are the other. */
sharing.put("/sharing/people/:person", smallBody, async (c) => {
	const names = namesFrom(await bodyOf(c));
	if (!names) {
		return invalidNames(c);
	}
	const { meta } = await c.env.DB.prepare(
		`UPDATE sharing SET names = ?3 WHERE person_id = ?1 AND other_id = ?2
			AND NOT ${areApart("?1", "?2")}`,
	)
		.bind(c.get("personId"), c.req.param("person"), names)
		.run();
	return meta.changes ? c.body(null, 204) : noPerson(c);
});

/** Says yes to sharing meals with someone who shares scores already. It starts once both have. */
sharing.put("/sharing/people/:person/meals", async (c) => {
	const [me, other] = [c.get("personId"), c.req.param("person")];
	const [said] = await c.env.DB.batch([
		c.env.DB.prepare(sayYesToMeals).bind(me, other),
		c.env.DB.prepare(agreeOnMeals).bind(me, other, newKey()),
	]);
	return said?.meta.changes ? c.body(null, 204) : noPerson(c);
});

/** Stops for both at once. Their meals together go from each other's app too. */
sharing.delete("/sharing/people/:person", async (c) => {
	const between = [c.get("personId"), c.req.param("person")];
	await c.env.DB.batch(
		[
			endMeals,
			endParts,
			`DELETE FROM sharing WHERE (person_id = ?1 AND other_id = ?2)
				OR (person_id = ?2 AND other_id = ?1)`,
		].map((sql) => c.env.DB.prepare(sql).bind(...between)),
	);
	return c.body(null, 204);
});

/**
 * The average that each person gave the real places around a town, for whoever shares scores with them. It
 * never says when they went or how often. The phone knows what the places are called. Places added by hand,
 * which could be somebody's home, and hidden scores are left out. Each person's are worked out alone, in the
 * order of the index `diary_scores`, because sorting everybody's together reads every visit twice.
 */
sharing.post("/sharing/scores", smallBody, async (c) => {
	const near = nearFrom(await askedFrom(c));
	if (!near) {
		return c.json({ error: "invalid_search" }, 400);
	}
	const { results } = await c.env.DB.prepare(
		`SELECT sharing.other_id AS id, (SELECT json_group_array(json_object('overtureId', place, 'score', score)) FROM (
			SELECT ${placeIs("overtureId")} AS place, round(avg(diary.body ->> '$.score'), 1) AS score
			FROM diary INDEXED BY diary_scores
			WHERE diary.person_id = sharing.other_id AND diary.kind = 'visit'
				AND ${placeIs("position.latitude")} BETWEEN ?2 AND ?3
				AND ${placeIs("position.longitude")} BETWEEN ?4 AND ?5
				AND typeof(diary.body ->> '$.score') IN ('integer', 'real')
				AND diary.body ->> '$.score' BETWEEN 1 AND 10
				AND typeof(${placeIs("overtureId")}) = 'text'
				AND length(${placeIs("overtureId")}) BETWEEN 1 AND ${longestPlace}
			GROUP BY ${placeIs("overtureId")}
			HAVING NOT EXISTS (SELECT 1 FROM hidden_scores WHERE hidden_scores.person_id = sharing.other_id
				AND hidden_scores.overture_id = ${placeIs("overtureId")}))) AS places
		FROM sharing WHERE sharing.person_id = ?1 AND ${sharesWith("?1", "sharing.other_id")}
		ORDER BY sharing.other_id`,
	)
		.bind(c.get("personId"), near.south, near.north, near.west, near.east)
		.all<{ id: string; places: string }>();
	const people = results.map(({ id, places }) => ({ id, places: JSON.parse(places) as unknown }));
	return c.json({
		people: people.filter(({ places }) => Array.isArray(places) && places.length > 0),
	});
});

/** Hides the score of a real place, or shows it again. The place is in the body, as anything about where someone goes. */
sharing.put("/sharing/hidden", smallBody, async (c) => {
	const { place, hidden } = await bodyOf(c);
	if (
		typeof place !== "string" ||
		place === "" ||
		place.length > longestPlace ||
		typeof hidden !== "boolean"
	) {
		return c.json({ error: "invalid_place" }, 400);
	}
	if (!hidden) {
		await c.env.DB.prepare("DELETE FROM hidden_scores WHERE person_id = ? AND overture_id = ?")
			.bind(c.get("personId"), place)
			.run();
		return c.body(null, 204);
	}
	const [, kept] = await c.env.DB.batch([
		c.env.DB.prepare(
			`INSERT INTO hidden_scores (person_id, overture_id) SELECT ?1, ?2
			WHERE (SELECT count(*) FROM hidden_scores WHERE person_id = ?1) < ${mostHidden}
			ON CONFLICT DO NOTHING`,
		).bind(c.get("personId"), place),
		c.env.DB.prepare("SELECT 1 FROM hidden_scores WHERE person_id = ? AND overture_id = ?").bind(
			c.get("personId"),
			place,
		),
	]);
	return kept?.results.length ? c.body(null, 204) : c.json({ error: "too_many_places" }, 409);
});

const areSharing = async (db: D1Database, one: string, other: string) =>
	(await db
		.prepare(`SELECT 1 WHERE ${sharesWith("?1", "?2")}`)
		.bind(one, other)
		.first()) !== null;

/** Lets go of invites and answers that are too old to count. The privacy page says how long they stay. */
export const forgetSharing = (db: D1Database) => [
	db.prepare("DELETE FROM sharing_links WHERE expires_at <= unixepoch()"),
	db.prepare(`DELETE FROM sharing_requests WHERE NOT ${stillCounts}`),
];
