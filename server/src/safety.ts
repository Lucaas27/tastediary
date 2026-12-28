import { Hono } from "hono";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Blocking, suspending, and what a report hides. Everything that shows one person something of another's must use
// the rules here, in lists for chosen people and in public ones alike. Reporting is in `reports.ts`.

/**
 * Whether we suspended the person in `who`, or either of the two. Each is asked about alone, because D1
 * counts every name in an `IN (…)` as a row read, for every visit that a search looks at.
 */
export const isSuspended = (...who: Array<string>) =>
	`(${who
		.map((one) => `EXISTS (SELECT 1 FROM suspensions WHERE suspensions.person_id = ${one})`)
		.join(" OR ")})`;

/**
 * Whether one of these two has blocked the other, or we suspended one of them. Someone suspended is
 * apart from everybody, both ways, so that nobody is read by a person they can no longer see.
 */
export const areApart = (one: string, other: string) => `(${one} <> ${other} AND (
	EXISTS (SELECT 1 FROM blocks
		WHERE (blocks.person_id = ${one} AND blocks.blocked_id = ${other})
			OR (blocks.person_id = ${other} AND blocks.blocked_id = ${one}))
	OR ${isSuspended(one, other)}))`;

/**
 * Whether person `one` and person `other` agreed to share scores. Everything that they see of each other
 * because of it must use this.
 */
export const sharesWith = (one: string, other: string) => `(EXISTS (SELECT 1 FROM sharing
	WHERE sharing.person_id = ${one} AND sharing.other_id = ${other}) AND NOT ${areApart(one, other)})`;

/** Whether both also said yes to sharing the meals that they tag each other in. */
export const sharesMeals = (one: string, other: string) => `(EXISTS (SELECT 1 FROM sharing
	WHERE sharing.person_id = ${one} AND sharing.other_id = ${other}
		AND sharing.agreement IS NOT NULL) AND NOT ${areApart(one, other)})`;

/** Whether person ?1 reported the visit in `visit`. */
export const isReportedVisit = (
	visit: string,
) => `EXISTS (SELECT 1 FROM reports WHERE reports.reporter_id = ?1
	AND reports.person_id = ${visit}.person_id AND reports.entry_id = ${visit}.id
	AND reports.comment_id IS NULL)`;
const maySee = (meal: string) => `(${meal}.kind = 'visit' AND ${meal}.body IS NOT NULL
	AND EXISTS (SELECT 1 FROM meal_people AS mine WHERE mine.other_id = ?1
		AND mine.person_id = ${meal}.person_id AND mine.visit_id = ${meal}.id AND mine.not_there = 0)
	AND ${sharesMeals("?1", `${meal}.person_id`)} AND NOT ${isReportedVisit(meal)})`;
const isAt = (meal: string) => `(guest.not_there = 0
	AND ${sharesMeals(`${meal}.person_id`, "guest.other_id")}
	AND NOT ${areApart("?1", "guest.other_id")})`;

/**
 * Whether person ?1 may see the visit in `diary` because its author tagged them. Everything that gives
 * someone a meal, or anything of it, must use this. Its author has it in their own diary.
 */
export const maySeeMeal = maySee("diary");

/**
 * Whether person ?1 may know that the one in `guest` was at the meal in `diary`. They needn't share
 * meals with each other, because they were at the same table. Both share them with its author.
 */
export const isAtMeal = isAt("diary");

/**
 * Whether person ?1 may see the visit in `diary` because its author joined it to a meal that ?1 logged or
 * may see. They see it for as long as they may know that its author was there. Only the first that someone
 * joined to a meal counts.
 */
export const maySeePart = `(diary.kind = 'visit' AND diary.body IS NOT NULL AND EXISTS (
	SELECT 1 FROM meal_parts AS part
	JOIN diary AS whole ON whole.person_id = part.author_id AND whole.id = part.meal_id
		AND whole.body IS NOT NULL
	JOIN meal_people AS guest ON guest.person_id = part.author_id AND guest.visit_id = part.meal_id
		AND guest.other_id = part.person_id
	WHERE part.person_id = diary.person_id AND part.visit_id = diary.id AND part.taken_out = 0
		AND ${isAt("whole")} AND (part.author_id = ?1 OR ${maySee("whole")})
		AND part.visit_id = (SELECT visit_id FROM meal_parts AS one WHERE one.author_id = part.author_id
			AND one.meal_id = part.meal_id AND one.person_id = part.person_id AND one.taken_out = 0
			ORDER BY added_at, visit_id LIMIT 1))
	AND NOT ${isReportedVisit("diary")})`;

/** Whether these two were at one meal, and may see each other there. */
export const wereTogether = async (db: D1Database, personId: string, other: string) =>
	(await db
		.prepare(
			`SELECT 1 FROM meal_people AS guest
			JOIN diary ON diary.person_id = guest.person_id AND diary.id = guest.visit_id
			WHERE guest.other_id = ?2 AND ${isAtMeal} AND ${maySeeMeal} LIMIT 1`,
		)
		.bind(personId, other)
		.first()) !== null;

/** Whether the visit in `entry` is one that person ?1 would rather not see, or may not. */
export const isKeptAway = `(${areApart("?1", "entry.person_id")} OR EXISTS (SELECT 1 FROM reports
	WHERE reports.reporter_id = ?1 AND reports.person_id = entry.person_id
		AND reports.entry_id = entry.entry_id AND reports.comment_id IS NULL))`;

/** Whether person ?1 reported the comment in `talk`. */
export const isReported = `EXISTS (SELECT 1 FROM reports
	WHERE reports.reporter_id = ?1 AND reports.comment_id = talk.id)`;

/** How long a new account's photos stay out of public lists. */
const newFor = 3 * 24 * 60 * 60;
/** This many people have to report something before it hides from others too. */
const enoughReports = 2;

/**
 * Why the photos of `who`'s visit `entry`, or else the photo of `who`, wait before everyone may see
 * them in public lists: two people reported it and we haven't looked, or the account is new. Null
 * when they don't. The people in a list see them all the same.
 */
export const whyPhotosWait = (who: string, entry = "NULL") => `(CASE
	WHEN (SELECT count(DISTINCT coalesce(reporter_id, id)) FROM reports WHERE handled_at IS NULL
		AND reports.person_id = ${who} AND reports.entry_id IS ${entry} AND comment_id IS NULL
		AND (reports.entry_id IS NOT NULL OR reports.list_id IS NULL))
		>= ${enoughReports} THEN json_object('why', 'reported')
	ELSE (SELECT json_object('why', 'new', 'until', newcomer.created_at + ${newFor})
		FROM people AS newcomer
		WHERE newcomer.id = ${who} AND newcomer.created_at > unixepoch() - ${newFor}) END)`;

/** Whether they wait for person ?1. Everyone sees their own. */
export const isWaiting = (who: string, entry?: string) =>
	`(${who} <> ?1 AND ${whyPhotosWait(who, entry)} IS NOT NULL)`;

export const safety = new Hono<SignedIn>();
safety.use(noStore);
safety.use("/blocks/*", signedIn);

/** The people this person blocked, the latest first. */
safety.get("/blocks", async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT people.id, people.name FROM blocks JOIN people ON people.id = blocked_id
		WHERE person_id = ? ORDER BY blocks.created_at DESC, people.id`,
	)
		.bind(c.get("personId"))
		.all<{ id: string; name: string | null }>();
	return c.json({ people: results });
});

/** Rows of person ?2 in a list of person ?1, and the other way round. */
const inEachOthers = (who: string) => `(${who} = ?2 AND list_id IN (
		SELECT id FROM lists WHERE owner_id = ?1))
	OR (${who} = ?1 AND list_id IN (SELECT id FROM lists WHERE owner_id = ?2))`;

/** Takes the meals of ?1 and ?2 from each other. That they weren't at one stays, or it could come back. */
export const endMeals = `DELETE FROM meal_people WHERE not_there = 0
	AND ((other_id = ?1 AND person_id = ?2) OR (other_id = ?2 AND person_id = ?1))`;
/** The same for what one of them joined to a meal of the other's. */
export const endParts = `DELETE FROM meal_parts WHERE taken_out = 0
	AND ((author_id = ?1 AND person_id = ?2) OR (author_id = ?2 AND person_id = ?1))`;

/** Rows between ?1 and ?2, whoever of them it was. */
const betweenThem = `(person_id = ?1 AND other_id = ?2) OR (person_id = ?2 AND other_id = ?1)`;

/** They also stop sharing scores, and leave each other's lists, with everything they put or said there. */
safety.put("/blocks/:person", async (c) => {
	const [me, other] = [c.get("personId"), c.req.param("person")];
	const isThere =
		me !== other &&
		(await c.env.DB.prepare("SELECT 1 FROM people WHERE id = ?").bind(other).first());
	if (!isThere) {
		return c.json({ error: "no_person" }, 404);
	}
	await c.env.DB.batch(
		[
			"INSERT INTO blocks (person_id, blocked_id) VALUES (?1, ?2) ON CONFLICT DO NOTHING",
			endMeals,
			endParts,
			`DELETE FROM sharing WHERE ${betweenThem}`,
			`DELETE FROM sharing_requests WHERE ${betweenThem}`,
			`DELETE FROM linked_names WHERE ${betweenThem}`,
			`DELETE FROM list_people WHERE ${inEachOthers("person_id")}`,
			`DELETE FROM list_refusals WHERE ${inEachOthers("person_id")}`,
			`DELETE FROM list_entries WHERE taken_out = 0 AND (${inEachOthers("person_id")})`,
			`DELETE FROM list_comments WHERE ${inEachOthers("author_id")}`,
			`DELETE FROM list_reactions WHERE ${inEachOthers("author_id")}`,
		].map((step) => c.env.DB.prepare(step).bind(me, other)),
	);
	return c.body(null, 204);
});

/** Nobody goes back into a list by this. They have to be invited again. */
safety.delete("/blocks/:person", async (c) => {
	await c.env.DB.prepare("DELETE FROM blocks WHERE person_id = ? AND blocked_id = ?")
		.bind(c.get("personId"), c.req.param("person"))
		.run();
	return c.body(null, 204);
});
