import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { hasCode, written } from "./account-code.ts";
import { itsExactKind } from "./exact-kind.ts";
import { hashOf, newKey } from "./keys.ts";
import {
	agreedToShow,
	canJoinMore,
	hasJoined,
	hasPlace,
	hasRoom as listHasRoom,
	know,
	shareAList,
} from "./lists.ts";
import { askedFrom, nearFrom } from "./near.ts";
import { notTooMuch, notTooOften } from "./not-too-often.ts";
import { faceFor } from "./photo-checks.ts";
import { areApart, endMeals, endParts, isSuspended, sharesMeals, sharesWith } from "./safety.ts";
import { aDay, noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Two people agree, once, to share scores. One asks, by an invite or a request, and the other says yes.
// A request goes to someone in a list with them, or to whoever has the account code that they typed.
// Either can be for a list of theirs too, which one yes then covers.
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
/** Account codes that one person can try in a day, right or wrong. */
const mostCodes = 10;
const today = `unixepoch() / ${aDay}`;
const mostLinked = 200;

const placeIs = (field: string) => `diary.body ->> '$.place.${field}'`;

// These say no more than that it can't be done, so that nobody learns who has an account.
const noInvitation = (c: Context) => c.json({ error: "no_invitation" }, 404);
const noPerson = (c: Context) => c.json({ error: "no_person" }, 404);
const tooManyPeople = (c: Context) => c.json({ error: "too_many_people" }, 409);
const tooManyInvites = (c: Context) => c.json({ error: "too_many_invites" }, 409);
const tooManyCodes = (c: Context) => c.json({ error: "too_many_codes" }, 429);
const noList = (c: Context) => c.json({ error: "no_list" }, 404);
const invalidNames = (c: Context) => c.json({ error: "invalid_names" }, 400);

/** Whether the person in `who` can share with one more. */
const hasRoom = (who: string) =>
	`(SELECT count(*) FROM sharing AS theirs WHERE theirs.person_id = ${who}) < ${mostPeople}`;

/** Whether a request got a no that is over, so that the same person may be asked again. */
const noIsOver = `declined_at <= unixepoch() - ${noLasts}`;

/** Whether person ?1 can have one more invite or request waiting. Those by code don't say that they are. */
const canAsk = `(SELECT count(*) FROM sharing_links WHERE person_id = ?1 AND expires_at > unixepoch())
	+ (SELECT count(*) FROM sharing_requests WHERE person_id = ?1 AND by_code = 0 AND withdrawn = 0)
	< ${mostWaiting}`;

const openLink = `FROM sharing_links WHERE code_hash = ?1 AND expires_at > unixepoch()
	AND NOT ${isSuspended("sharing_links.person_id")}`;
const openRequest =
	"FROM sharing_requests WHERE person_id = ?1 AND other_id = ?2 AND declined_at IS NULL";
/** The same, or one that got a no. For whoever sent it that one still waits, until they take it back. */
const sentRequest =
	"FROM sharing_requests WHERE person_id = ?1 AND other_id = ?2 AND withdrawn = 0";

/**
 * Makes both rows at once, or neither. `asked` finds the one who asked, by ?1. Person ?2 says yes, and
 * calls them ?3. Whether that yes is about meals too is ?4. Each row keeps which invite of its own person
 * the other said yes to. For ?2 that is ?5, and null unless they asked too.
 */
const shareBoth = (
	asked: string,
) => `INSERT INTO sharing (person_id, other_id, names, meals, invite_id)
	WITH asker AS (SELECT person_id, names, meals, invite_id ${asked})
	SELECT person_id, ?2, names, meals, invite_id FROM asker WHERE ${isAllowed}
	UNION ALL SELECT ?2, person_id, ?3, ?4, ?5 FROM asker WHERE ${isAllowed}
	ON CONFLICT DO NOTHING`;
const isAllowed = `person_id <> ?2 AND NOT ${areApart("asker.person_id", "?2")}
	AND ${hasRoom("asker.person_id")} AND ${hasRoom("?2")}`;

/**
 * The list that an invite or request in `asked` is for too, while its sender can still ask people to it.
 * People see its name and whether it is public before they say yes.
 */
const forList = (
	asked: string,
) => `(SELECT json_object('name', lists.name, 'audience', lists.audience)
	FROM lists WHERE lists.id = ${asked}.list_id AND lists.owner_id = ${asked}.person_id
		AND lists.audience <> 'me')`;

/**
 * Lets person ?2 into the list that `asked` is for, once they share with whoever asked. ?3 is whether they
 * were told that everyone sees them there. Without room it does nothing, and the table still counts.
 */
const joinList = (asked: string) => `INSERT INTO list_people (list_id, person_id, joined_at, shown)
	SELECT lists.id, ?2, unixepoch(), iif(?3 AND lists.audience = 'public', 1, NULL)
	FROM (SELECT person_id, list_id ${asked}) AS asker
	JOIN lists ON lists.id = asker.list_id AND lists.owner_id = asker.person_id
	WHERE lists.audience <> 'me' AND ${sharesWith("?2", "asker.person_id")} AND ${canJoinMore("?2")}
		AND (${listHasRoom} OR ${hasPlace("lists.id", "?2")})
	ON CONFLICT (list_id, person_id) DO UPDATE SET joined_at = excluded.joined_at, shown = excluded.shown
		WHERE list_people.joined_at IS NULL`;

/** Between ?1 and ?2, whoever asked, once they share. */
const clearRequests = `DELETE FROM sharing_requests
	WHERE ((person_id = ?1 AND other_id = ?2) OR (person_id = ?2 AND other_id = ?1))
		AND EXISTS (SELECT 1 FROM sharing WHERE sharing.person_id = ?1 AND sharing.other_id = ?2)`;

/** The invite that a yes from now on is to. Who shares meals already said yes to another one. */
const setInvite = (id: string) =>
	`invite_id = iif(agreement IS NULL, coalesce(${id}, invite_id), invite_id)`;

/** Person ?1 says yes to meals with ?2, by the invite ?3 if they ask. It does nothing unless they share scores. */
const sayYesToMeals = `UPDATE sharing SET meals = 1, ${setInvite("?3")} WHERE person_id = ?1 AND other_id = ?2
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

type Sent = {
	names?: unknown;
	meals?: unknown;
	code?: unknown;
	/** The ID of a list when asking, and `true` when saying yes to one. */
	list?: unknown;
	/** A random ID of the sender's own, to know which invite got a yes. */
	invite?: unknown;
	place?: unknown;
	hidden?: unknown;
};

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

/** Without one that we can keep it is null, and no error, because an error could say that a code was right. */
const inviteFrom = ({ invite }: Sent) =>
	typeof invite === "string" && /^[\w-]{1,64}$/.test(invite) ? invite : null;

/** Whether a yes is about the list too. Only an app that showed its name says so. */
const isForList = (sent: Sent) => sent.list === true && mealsFrom(sent) === 1;

/** The ID of the list to ask for, null without one, or undefined when it can't be asked for. */
async function listFrom(c: Context<SignedIn>, { list, ...sent }: Sent) {
	if (list === undefined) {
		return null;
	}
	const found =
		typeof list === "string" &&
		mealsFrom(sent) === 1 &&
		(await c.env.DB.prepare(
			"SELECT 1 FROM lists WHERE id = ? AND owner_id = ? AND audience <> 'me'",
		)
			.bind(list, c.get("personId"))
			.first());
	return found ? list : undefined;
}

/** What `forList` gives, for the answer. Left out without a list, as older apps expect. */
const withList = (stored: string | number | null | undefined) =>
	typeof stored === "string" ? { list: JSON.parse(stored) as unknown } : {};

/** The code comes in the body, because an address can be recorded on its way here. */
const codeFrom = ({ code }: Sent) => hashOf(typeof code === "string" ? code : "");

/** Who an invite is from. It works before signing in, because the invite itself is the proof. */
sharing.post("/sharing/look", notTooOften, smallBody, async (c) => {
	const found = await c.env.DB.prepare(
		`SELECT (SELECT name FROM people WHERE id = person_id) AS "from", meals,
			${forList("sharing_links")} AS list ${openLink}`,
	)
		.bind(await codeFrom(await bodyOf(c)))
		.first<{ from: string | null; meals: number; list: string | null }>();
	return found
		? c.json({ from: found.from, meals: found.meals === 1, ...withList(found.list) })
		: noInvitation(c);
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
	const [people, requests, asked, links, hidden, linked] = await c.env.DB.batch<Row>(
		[
			`SELECT ${someone}, names, meals, agreement, invite_id, (SELECT meals FROM sharing AS theirs
				WHERE theirs.person_id = people.id AND theirs.other_id = ?1) AS their_meals
			FROM sharing JOIN people ON people.id = other_id
			WHERE person_id = ?1 AND NOT ${areApart("?1", "other_id")}
			ORDER BY people.name COLLATE NOCASE, people.id`,
			// The photo is only for people who share something, and a code is no proof of that.
			`SELECT ${someone}, by_code, meals, ${forList("sharing_requests")} AS list
			FROM sharing_requests JOIN people ON people.id = person_id
			WHERE other_id = ?1 AND declined_at IS NULL AND NOT ${areApart("?1", "sharing_requests.person_id")}
			ORDER BY sharing_requests.created_at, people.id`,
			// One that got a no is still here, so that nobody is told of it.
			// One by code isn't, because that would say whose it is.
			`SELECT people.id, people.name, list_id AS list FROM sharing_requests
			JOIN people ON people.id = other_id
			WHERE person_id = ?1 AND withdrawn = 0 AND by_code = 0
				AND NOT ${areApart("?1", "other_id")}
			ORDER BY sharing_requests.created_at, people.id`,
			`SELECT count(*) AS links FROM sharing_links
			WHERE person_id = ?1 AND expires_at > unixepoch()`,
			"SELECT overture_id FROM hidden_scores WHERE person_id = ?1 ORDER BY overture_id",
			"SELECT other_id AS id, names FROM linked_names WHERE person_id = ?1 ORDER BY other_id",
		].map((sql) => c.env.DB.prepare(sql).bind(c.get("personId"))),
	);
	return c.json({
		people: await Promise.all(
			(people?.results ?? []).map(async (row) => ({
				...(await withFace(row)),
				names: namesIn(String(row.names)),
				meals: { mine: row.meals === 1, theirs: row.their_meals === 1 },
				agreement: row.agreement,
				// Only of your own, and only once both agreed: before that it could say whose a code was.
				...(row.agreement && row.invite_id && { invite: row.invite_id }),
			})),
		),
		requests: await Promise.all(
			(requests?.results ?? []).map(async (row) => ({
				...(await withFace(row.by_code === 1 ? { ...row, photo: null } : row)),
				meals: row.meals === 1,
				...withList(row.list),
			})),
		),
		asked: (asked?.results ?? []).map(({ id, name, list }) => ({
			id,
			name,
			...(list && { list }),
		})),
		links: links?.results[0]?.links ?? 0,
		hidden: (hidden?.results ?? []).map((row) => row.overture_id),
		linked: (linked?.results ?? []).map(({ id, names }) => ({ id, names: namesIn(String(names)) })),
	});
});

/** An invite for one person. It can be sent, or shown as a code to scan. */
sharing.post("/sharing/links", smallBody, async (c) => {
	const body = await bodyOf(c);
	const names = namesFrom(body);
	if (!names) {
		return invalidNames(c);
	}
	const list = await listFrom(c, body);
	if (list === undefined) {
		return noList(c);
	}
	const code = newKey();
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO sharing_links (code_hash, person_id, names, meals, list_id, invite_id, expires_at)
		SELECT ?2, ?1, ?3, ?4, ?5, ?6, unixepoch() + ${linkLasts} WHERE ${canAsk}`,
	)
		.bind(c.get("personId"), await hashOf(code), names, mealsFrom(body), list, inviteFrom(body))
		.run();
	// The app says that it is for both only when the server says so too.
	return meta.changes ? c.json({ code, ...(list && { list: true }) }) : tooManyInvites(c);
});

/** Stops every invite that nobody has used, and every request that nobody has answered. */
sharing.delete("/sharing/links", async (c) => {
	await c.env.DB.batch(
		[
			"DELETE FROM sharing_links WHERE person_id = ?",
			"DELETE FROM sharing_requests WHERE person_id = ? AND declined_at IS NULL",
			// Those left got a no, which still holds. Whoever asked sees no more of them than of the others.
			"UPDATE sharing_requests SET withdrawn = 1 WHERE person_id = ?",
			// Two who share scores may still agree on meals, but not by an invite that was taken back.
			"UPDATE sharing SET invite_id = NULL WHERE person_id = ? AND agreement IS NULL",
		].map((sql) => c.env.DB.prepare(sql).bind(c.get("personId"))),
	);
	return c.body(null, 204);
});

/**
 * Person `me`, who shares scores with `other` already, says yes to meals with the invite `code`. If the
 * invite isn't about meals, or they share those too, it still works for someone else.
 */
const addMeals = (db: D1Database, code: string, me: string, other: string) => [
	db.prepare(sayYesToMeals).bind(me, other, null),
	db
		.prepare(
			`UPDATE sharing SET meals = 1, ${setInvite(`(SELECT invite_id ${openLink})`)}
				WHERE person_id = ?3 AND other_id = ?2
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
];

/** Says yes to an invite, and gives the ID of whoever sent it. */
sharing.post("/sharing/join", notTooOften, smallBody, async (c) => {
	const body = await bodyOf(c);
	const names = namesFrom(body);
	if (!names) {
		return invalidNames(c);
	}
	const me = c.get("personId");
	const code = await codeFrom(body);
	const invited = await c.env.DB.prepare(
		`SELECT person_id AS other, list_id AS list ${openLink} AND NOT ${areApart("?2", "sharing_links.person_id")}`,
	)
		.bind(code, me)
		.first<{ other: string; list: string | null }>();
	if (!invited) {
		return noInvitation(c);
	}
	const { other } = invited;
	if (other === me) {
		return c.json({ error: "own_invitation" }, 409);
	}
	const list = isForList(body) ? invited.list : null;
	const intoList = list
		? [c.env.DB.prepare(joinList(openLink)).bind(code, me, (await agreedToShow(c)) ? 1 : 0)]
		: [];
	const isIn = async () => list !== null && (await hasJoined(c.env.DB, list, me));
	const answer = async () => c.json({ id: other, ...((await isIn()) && { list }) });
	if (await areSharing(c.env.DB, me, other)) {
		const wasIn = await isIn();
		if (mealsFrom(body)) {
			const [joined] = await c.env.DB.batch([...intoList, ...addMeals(c.env.DB, code, me, other)]);
			if (list && !wasIn && joined?.meta.changes) {
				await c.env.DB.prepare("DELETE FROM sharing_links WHERE code_hash = ?").bind(code).run();
			}
		}
		return answer();
	}
	// One step, so that of two people with the same invite only the first gets in. It goes only if it
	// was used, which leaves it working when either has no room.
	const [made] = await c.env.DB.batch([
		c.env.DB.prepare(shareBoth(openLink)).bind(code, me, names, mealsFrom(body), null),
		...intoList,
		c.env.DB.prepare(
			`DELETE FROM sharing_links WHERE code_hash = ?1 AND EXISTS (SELECT 1 FROM sharing
			WHERE sharing.person_id = sharing_links.person_id AND sharing.other_id = ?2)`,
		).bind(code, me),
		c.env.DB.prepare(clearRequests).bind(other, me),
		c.env.DB.prepare(agreeOnMeals).bind(other, me, newKey()),
	]);
	// Without a change, a second tap may have come just after the first.
	if (made?.meta.changes || (await areSharing(c.env.DB, me, other))) {
		return answer();
	}
	const isLeft = await c.env.DB.prepare(`SELECT 1 ${openLink}`).bind(code).first();
	return isLeft ? tooManyPeople(c) : noInvitation(c);
});

type Asking = {
	names: string;
	meals: 0 | 1;
	list: string | null;
	invite: string | null;
	/** Whoever asks doesn't know whether the code is anyone's, so nothing may depend on what this does. */
	byCode?: boolean;
};

/**
 * Person `me` asks `other`. If the other one asked too, that is two times yes. All in one step, so that it
 * also works when both ask at once, and nothing is left waiting between two who share or are blocked by now.
 * One by code doesn't count towards those that may wait, or that number would say that the code was right.
 *
 * Whoever asks may never learn of a no. So a request that got one shows and counts like an open one until
 * they take it back, and asking after that makes it as new. Only the other one's side differs: they aren't
 * asked again before 30 days after their no. If they ask by themselves, that is their yes.
 */
async function ask(
	db: D1Database,
	me: string,
	other: string,
	{ names, meals, list, invite, byCode = false }: Asking,
) {
	const [, , , asked] = await db.batch([
		db
			.prepare(
				`DELETE FROM sharing_requests WHERE person_id = ?1 AND other_id = ?2
					AND withdrawn = 1 AND ${noIsOver}`,
			)
			.bind(me, other),
		db
			.prepare(
				`UPDATE sharing_requests SET declined_at = NULL WHERE person_id = ?1 AND other_id = ?2
					AND ${noIsOver}`,
			)
			.bind(me, other),
		db.prepare(shareBoth(sentRequest)).bind(other, me, names, meals, invite),
		db
			.prepare(
				`INSERT INTO sharing_requests (person_id, other_id, names, meals, list_id, by_code, invite_id)
				SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
				WHERE ?1 <> ?2 AND EXISTS (SELECT 1 FROM people WHERE id = ?2)
					AND (?6 OR ${canAsk}) AND NOT ${areApart("?1", "?2")}
					AND NOT EXISTS (SELECT 1 FROM sharing WHERE person_id = ?1 AND other_id = ?2)
					AND NOT EXISTS (SELECT 1 FROM sharing_requests
						WHERE person_id = ?2 AND other_id = ?1 AND withdrawn = 0)
				ON CONFLICT DO UPDATE SET
					names = iif(withdrawn, excluded.names, names),
					meals = iif(withdrawn, excluded.meals, meals),
					created_at = iif(withdrawn, unixepoch(), created_at),
					list_id = iif(withdrawn, excluded.list_id, coalesce(excluded.list_id, list_id)),
					by_code = iif(withdrawn, excluded.by_code, min(by_code, excluded.by_code)),
					invite_id = iif(withdrawn, excluded.invite_id, coalesce(invite_id, excluded.invite_id)),
					withdrawn = 0
					WHERE withdrawn = 1
						OR (excluded.list_id IS NOT NULL AND list_id IS NOT excluded.list_id)
						OR by_code > excluded.by_code
						OR (invite_id IS NULL AND excluded.invite_id IS NOT NULL)`,
			)
			.bind(me, other, names, meals, list, byCode ? 1 : 0, invite),
		db.prepare(clearRequests).bind(other, me),
		// They may share scores already.
		...(meals ? [db.prepare(sayYesToMeals).bind(me, other, invite)] : []),
		db.prepare(agreeOnMeals).bind(other, me, newKey()),
	]);
	return (asked?.meta.changes ?? 0) > 0;
}

/** Asks someone in a list with them. For anyone else it takes an invite, or their code. */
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
	const list = await listFrom(c, body);
	if (list === undefined) {
		return noList(c);
	}
	const asked = await ask(c.env.DB, me, other, {
		names,
		meals: mealsFrom(body),
		list,
		invite: inviteFrom(body),
	});
	if (asked || (await areSharing(c.env.DB, me, other))) {
		return c.body(null, 204);
	}
	if (await isAskedBy(c, other, sentRequest)) {
		return tooManyPeople(c);
	}
	const isWaiting = await c.env.DB.prepare(`SELECT 1 ${sentRequest}`).bind(me, other).first();
	return isWaiting ? c.json({ error: "asked_already" }, 409) : tooManyInvites(c);
});

/**
 * Asks whoever has an account code. The answer is the same whether it is right, wrong, their own, blocked,
 * suspended or already at the table, and so is what the database is asked. Every try counts, for the same
 * reason. Nothing else may say which it was: see `asked` above.
 */
sharing.post("/sharing/codes", notTooOften, smallBody, async (c) => {
	const me = c.get("personId");
	const body = await bodyOf(c);
	const names = namesFrom(body);
	if (!names) {
		return invalidNames(c);
	}
	const list = await listFrom(c, body);
	if (list === undefined) {
		return noList(c);
	}
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO code_tries (person_id, day, tries) VALUES (?, ${today}, 1)
		ON CONFLICT DO UPDATE SET tries = iif(day = ${today}, tries + 1, 1), day = ${today}
		WHERE day <> ${today} OR tries < ${mostCodes}`,
	)
		.bind(me)
		.run();
	if (!meta.changes) {
		return tooManyCodes(c);
	}
	const typed = typeof body.code === "string" ? body.code.slice(0, 50) : "";
	const other = await c.env.DB.prepare(`SELECT id FROM people WHERE ${hasCode("?")}`)
		.bind(typed)
		.first<string>("id");
	await ask(c.env.DB, me, other ?? "", {
		names,
		meals: mealsFrom(body),
		list,
		invite: inviteFrom(body),
		byCode: true,
	});
	return c.body(null, 204);
});

const isAskedBy = (c: Context<SignedIn>, other: string, request = openRequest) =>
	c.env.DB.prepare(`SELECT 1 ${request} AND NOT ${areApart("?1", "?2")}`)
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
		c.env.DB.prepare(shareBoth(openRequest)).bind(other, me, names, mealsFrom(body), null),
		...(isForList(body)
			? [c.env.DB.prepare(joinList(openRequest)).bind(other, me, (await agreedToShow(c)) ? 1 : 0)]
			: []),
		c.env.DB.prepare(clearRequests).bind(other, me),
		// They may share scores already.
		...(mealsFrom(body) ? [c.env.DB.prepare(sayYesToMeals).bind(me, other, null)] : []),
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

/**
 * Says which names in this person's diary are someone's account, or that none are. It shares nothing, and
 * nobody else hears of it. It takes someone they can see already, so that it can't be used to look for people.
 */
sharing.put("/sharing/linked/:person", smallBody, async (c) => {
	const [me, other] = [c.get("personId"), c.req.param("person")];
	const names = namesFrom(await bodyOf(c));
	if (!names) {
		return invalidNames(c);
	}
	if (names === "[]") {
		await c.env.DB.prepare("DELETE FROM linked_names WHERE person_id = ? AND other_id = ?")
			.bind(me, other)
			.run();
		return c.body(null, 204);
	}
	if (me === other || !(await know(c.env.DB, me, other))) {
		return noPerson(c);
	}
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO linked_names (person_id, other_id, names) SELECT ?1, ?2, ?3
		WHERE EXISTS (SELECT 1 FROM linked_names WHERE person_id = ?1 AND other_id = ?2)
			OR (SELECT count(*) FROM linked_names WHERE person_id = ?1) < ${mostLinked}
		ON CONFLICT DO UPDATE SET names = excluded.names`,
	)
		.bind(me, other, names)
		.run();
	return meta.changes ? c.body(null, 204) : tooManyPeople(c);
});

/** Says yes to sharing meals with someone who shares scores already. It starts once both have. */
sharing.put("/sharing/people/:person/meals", smallBody, async (c) => {
	const [me, other] = [c.get("personId"), c.req.param("person")];
	// Older apps send no body.
	const invite = inviteFrom(await bodyOf(c));
	const [said] = await c.env.DB.batch([
		c.env.DB.prepare(sayYesToMeals).bind(me, other, invite),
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

/** Of each person's best places, so many come with their name. */
const mostLoved = 50;
/** As `lovedFrom` in the app. */
const lovedFrom = 8;
const averagesOf = (who: string) => `SELECT ${placeIs("overtureId")} AS place,
		round(avg(diary.body ->> '$.score'), 1) AS score
	FROM diary INDEXED BY diary_scores
	WHERE diary.person_id = ${who} AND diary.kind = 'visit'
		AND typeof(diary.body ->> '$.score') IN ('integer', 'real')
		AND diary.body ->> '$.score' BETWEEN 1 AND 10
		AND typeof(${placeIs("overtureId")}) = 'text'
		AND length(${placeIs("overtureId")}) BETWEEN 1 AND ${longestPlace}
	GROUP BY ${placeIs("overtureId")}
	HAVING NOT EXISTS (SELECT 1 FROM hidden_scores WHERE hidden_scores.person_id = ${who}
		AND hidden_scores.overture_id = ${placeIs("overtureId")})`;

/**
 * The averages of everyone at this person's table, wherever the places are, for finding whose taste is
 * closest. The phone compares them. The question names nobody and no place, and the answer has everyone, so
 * this server never learns who the closest one is. See
 * docs/adr/2026-12-28-the-phone-finds-your-taste-twin.md.
 *
 * `loved` has the names of their best places, because the phone may not know them. Someone who turned their
 * top three off has none there: the first of these are the same places.
 */
const tableScores = `SELECT mine.other_id AS id,
		(SELECT json_group_array(json_object('overtureId', place, 'score', score))
			FROM (${averagesOf("mine.other_id")})) AS places,
		(SELECT json_group_array(json((SELECT json_patch(
				json_object('overtureId', best.place, 'name', ${placeIs("name")}, 'kind', ${placeIs("kind")}),
				json_object('address', ${placeIs("address")}, 'exactKind', ${itsExactKind},
					'position', json(diary.body -> '$.place.position')))
			FROM diary INDEXED BY diary_scores
			WHERE diary.person_id = mine.other_id AND diary.kind = 'visit'
				AND ${placeIs("overtureId")} = best.place
			ORDER BY changed_at DESC, id LIMIT 1)))
			FROM (SELECT place FROM (${averagesOf("mine.other_id")})
				WHERE score >= ${lovedFrom} AND people.top_three IS NOT 0
				ORDER BY score DESC, place LIMIT ${mostLoved}) AS best) AS loved
	FROM sharing AS mine JOIN people ON people.id = mine.other_id
	WHERE mine.person_id = ?1 AND ${sharesMeals("?1", "mine.other_id")}
	ORDER BY mine.other_id`;

sharing.get("/sharing/table-scores", async (c) => {
	const { results } = await c.env.DB.prepare(tableScores)
		.bind(c.get("personId"))
		.all<{ id: string; places: string; loved: string }>();
	return c.json({
		people: results
			.map(({ id, places, loved }) => ({
				id,
				places: JSON.parse(places) as unknown,
				loved: JSON.parse(loved) as unknown,
			}))
			.filter(({ places }) => Array.isArray(places) && places.length > 0),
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
	db.prepare(`DELETE FROM sharing_requests WHERE withdrawn = 1 AND ${noIsOver}`),
	db.prepare(`DELETE FROM code_tries WHERE day < ${today}`),
];
