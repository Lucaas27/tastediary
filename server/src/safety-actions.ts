// What we can do about a report: what each does, in words and in SQL. The commands in `server/safety/` and
// the owner's page (`owner-reports.ts`) both use this, so that they can't differ. docs/safety.md says
// when to use which.

import { written } from "./account-code.ts";
import { holdSteps, isByItself } from "./hold.ts";
import { howHeld, inDanger, tidy, urgentAbout } from "./safety-lists.ts";
import type { Row } from "./safety-lists.ts";
import type { Switchable } from "./switched-off.ts";

export type Step = { sql: string; params?: Array<string> };
/** Runs these together in one database, and gives the rows of each. */
export type Query = (steps: Array<Step>) => Promise<Array<Array<Row>>>;

export type Command = {
	/** What it needs after its name. */
	about: "report" | "held report" | "person" | "sign-in" | "photo" | "setting" | "list";
	/** What it needs after that, if anything. Its steps take that as ?2. */
	more?: { isGood: RegExp; wants: string };
	/** Asks why, and until when if it can end. Its steps take the answer as ?2, in JSON, or nothing. */
	why?: { canEnd: boolean };
	/** Finds what it is about, and names it in the words of `says`. */
	look: string;
	/** What it will do, or why it can't. */
	says: (found: Row) => { will: string } | { cannot: string };
	/** Each takes the ID once or more, as ?1. */
	steps: Array<string>;
	/** Gives a row if it worked, when what it is about may go while someone thinks about the answer. */
	proof?: string;
};

/** For a list whose own name can't stay. */
const newName = "List";

/** Every report of the same thing as report ?1. We only look at it once. */
const handle = `UPDATE reports SET handled_at = unixepoch() WHERE handled_at IS NULL
	AND person_id = (SELECT person_id FROM reports WHERE id = ?1)
	AND entry_id IS (SELECT entry_id FROM reports WHERE id = ?1)
	AND comment_id IS (SELECT comment_id FROM reports WHERE id = ?1)
	AND (entry_id IS NOT NULL OR list_id IS (SELECT list_id FROM reports WHERE id = ?1))`;

/** The list whose name report ?1 is about. */
const itsList = `(id, owner_id) = (SELECT list_id, person_id FROM reports WHERE id = ?1
	AND entry_id IS NULL)`;

/** Every report of the same visit as report ?1. Acting on one closes them all, so it must see to them all. */
const sameVisit = `FROM reports AS one JOIN reports AS asked ON asked.id = ?1
	AND asked.person_id = one.person_id AND asked.entry_id = one.entry_id
	WHERE one.comment_id IS NULL`;

/** Where the visit in report ?1 is: the lists it was reported in, and any other that is public. */
const itsPlaces = `(person_id, entry_id) = (SELECT person_id, entry_id FROM reports WHERE id = ?1
		AND comment_id IS NULL)
	AND taken_out = 0 AND list_id IN (SELECT one.list_id ${sameVisit} AND one.list_id IS NOT NULL
		UNION SELECT id FROM lists WHERE audience = 'public')`;

/** Who else sees the visit in report ?1 because they were there, when anyone reported it as a meal. */
const itsGuests = `(person_id, visit_id) = (SELECT person_id, entry_id FROM reports WHERE id = ?1
		AND comment_id IS NULL)
	AND not_there = 0 AND EXISTS (SELECT 1 ${sameVisit} AND one.list_id IS NULL)`;

/** The same visit, where its author joined it to a meal of someone else's. */
const itsMeal = `(person_id, visit_id) = (SELECT person_id, entry_id FROM reports WHERE id = ?1
		AND comment_id IS NULL)
	AND taken_out = 0 AND EXISTS (SELECT 1 ${sameVisit} AND one.list_id IS NULL)`;

const reported = `SELECT reports.*, people.name, people.photo,
	(SELECT count(*) FROM list_comments WHERE id = reports.comment_id
		AND author_id = reports.person_id) AS comments,
	(SELECT count(*) FROM list_entries WHERE ${itsPlaces}) AS lists,
	(SELECT count(*) FROM meal_people WHERE ${itsGuests})
		+ (SELECT count(*) FROM meal_parts WHERE ${itsMeal}) AS guests,
	(SELECT name FROM lists WHERE ${itsList}) AS list_name,
	(SELECT audience FROM lists WHERE ${itsList}) AS audience,
	${howHeld}
	FROM reports JOIN people ON people.id = person_id WHERE reports.id = ?1`;

/** Report ?1, or what is still held of it when the account is gone and has taken the report along. */
const toHold = `SELECT reports.kept, reports.entry_id, reports.comment_id, reports.id IS NULL AS is_gone,
	coalesce(people.name, (SELECT body ->> '$.name' FROM held_things
		WHERE report_id = ?1 AND what = 'account')) AS name,
	held.id IS NOT NULL AND NOT ${isByItself} AS is_held, held.id IS NOT NULL AS has_copy,
	held.sent_at IS NULL AND held.until <= unixepoch() AS is_over
	FROM (SELECT ?1 AS id) AS asked LEFT JOIN reports USING (id)
	LEFT JOIN held_reports AS held ON held.id = asked.id
	LEFT JOIN people ON people.id = reports.person_id
	WHERE reports.id IS NOT NULL OR held.id IS NOT NULL`;

const onDay = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" });
/** Someone's name with what tells them apart from others who have it. */
const exactly = ({ name, code, created_at }: Row) =>
	`${tidy(name ?? null)} (${written(code) ?? "no code"}, joined ${onDay.format(Number(created_at) * 1000)})`;

const someone = `SELECT people.name, people.code, people.created_at, suspensions.for_good,
	(SELECT count(*) FROM lists WHERE owner_id = people.id AND audience <> 'me') AS lists
	FROM people LEFT JOIN suspensions ON suspensions.person_id = people.id WHERE people.id = ?1`;

const whatStops = ({ name, lists }: Row) =>
	`Nobody else sees what ${tidy(name)} shares, and they see nothing of others. ${lists === 1 ? "1 list" : `${lists} lists`} of theirs ${lists === 1 ? "closes" : "close"} to everyone else. They keep their diary, and the app tells them.`;

/** What the owner answered to `why`. A command asks nothing, and then each of these is empty. */
const answered = (field: "reason" | "days" | "note") =>
	`nullif(nullif(?2, '') ->> '$.${field}', '')`;

/** Said before anything that closes a report, because its copy goes soon after. */
const holdFirst = ({ reason, is_held, held_until }: Row) =>
	reason === inDanger && !is_held
		? ` It was sent because a child may be in danger, and ${held_until === null ? "it isn’t held" : `it is only held until ${held_until}`}. If this may be the sexual abuse of a child, stop here and use hold first.`
		: "";

const heldOne = `SELECT *, ${isByItself} AS is_short, date(sent_at, 'unixepoch') AS sent,
	date(until, 'unixepoch') AS goes FROM held_reports AS held WHERE id = ?1`;

const notAList = { cannot: "That report isn’t about a list, or the list is gone." };

const flagged = `SELECT people.name, photo_checks.state, photo_checks.version, decided_at, ${urgentAbout} FROM photo_checks
	JOIN people ON people.id = person_id WHERE photo_checks.id = ?1`;
const notFlagged = { cannot: "That photo isn’t hidden by a check any more." };

/** Switches off a feature, or leaves it to its settings again. */
const switchFor = (
	feature: Switchable,
	name: string,
	{ on, off }: { on: string; off: string } = {
		on: `Lets everyone use ${name} again, up to its limits.`,
		off: `Stops ${name} for everyone, at once. Nothing they have is lost.`,
	},
): Command => ({
	about: "setting",
	look: `SELECT ?1 AS wanted, NOT EXISTS (SELECT 1 FROM switched_off WHERE feature = '${feature}') AS is_on
		WHERE ?1 IN ('on', 'off')`,
	says: ({ wanted, is_on }) =>
		(wanted === "on") === Boolean(is_on)
			? { cannot: `${name} is ${tidy(wanted)} already.` }
			: wanted === "on"
				? { will: on }
				: { will: off },
	steps: [
		`INSERT INTO switched_off (feature) SELECT '${feature}' WHERE ?1 = 'off' ON CONFLICT DO NOTHING`,
		`DELETE FROM switched_off WHERE feature = '${feature}' AND ?1 = 'on'`,
	],
});

/** Only one that is public. The others are nobody's business, ours neither. */
const publicList = "(SELECT id FROM lists WHERE id = ?1 AND audience = 'public')";
const lookAtList = `SELECT lists.name AS list_name, people.name FROM lists
	JOIN people ON people.id = lists.owner_id WHERE lists.id = ${publicList}`;

export const commands: Record<string, Command> = {
	"list-name": {
		about: "list",
		look: lookAtList,
		says: ({ list_name, name }) =>
			list_name === newName
				? { cannot: `It is called “${newName}” already.` }
				: {
						will: `Changes the name of ${tidy(name)}’s public list “${tidy(list_name)}” to “${newName}”. They can change it again. Reports about it stay open.`,
					},
		steps: [`UPDATE lists SET name = '${newName}' WHERE id = ${publicList}`],
	},
	"list-private": {
		about: "list",
		look: lookAtList,
		says: ({ list_name, name }) => ({
			will: `Makes ${tidy(name)}’s public list “${tidy(list_name)}” “Only me”, so nobody else can open it, and stops its unused links. They can share it again. Reports about it stay open.`,
		}),
		steps: [
			`DELETE FROM list_links WHERE list_id = ${publicList}`,
			`UPDATE list_people SET shown = NULL WHERE list_id = ${publicList}`,
			`UPDATE lists SET audience = 'me' WHERE id = ${publicList}`,
		],
	},
	voice: switchFor("voice", "logging by voice"),
	order: switchFor("order", "“What should I order?”"),
	surprises: switchFor("surprises", "surprise dinner", {
		on: "People can plan one again. Links already sent work again.",
		off: "People can’t plan one, and links already sent stop working. Nothing is deleted, and turning it on again brings back every dinner that isn’t over.",
	}),
	"delete-comment": {
		about: "report",
		look: reported,
		says: ({ comment_id, comments, name, words, ...rest }) =>
			comment_id === null
				? { cannot: "That report isn’t about a comment." }
				: comments === 0
					? { cannot: "That comment is gone already. Close the report instead." }
					: {
							will: `Deletes this comment of ${tidy(name)}’s, for good: “${tidy(words)}”. The report is closed.${holdFirst(rest)}`,
						},
		steps: [
			`DELETE FROM list_comments WHERE (id, author_id) =
				(SELECT comment_id, person_id FROM reports WHERE id = ?1)`,
			handle,
		],
	},
	"take-out": {
		about: "report",
		look: reported,
		says: ({ entry_id, comment_id, lists, guests, name, ...rest }) =>
			entry_id === null || comment_id !== null
				? { cannot: "That report isn’t about a visit or a place to try." }
				: guests !== 0
					? {
							will: `Takes this of ${tidy(name)}’s from the app of everyone else at that visit, for good${lists === 0 ? "" : `, and out of ${lists === 1 ? "1 list" : `${lists} lists`}`}. It stays in their diary. The report is closed.${holdFirst(rest)}`,
						}
					: lists === 0
						? { cannot: "Nobody else sees that any more. Close the report instead." }
						: {
								will: `Takes this of ${tidy(name)}’s out of ${lists === 1 ? "1 list" : `${lists} lists`}, for good, with what was said about it. That is any list it was reported in, and any other that is public. It stays in their diary. The report is closed.${holdFirst(rest)}`,
							},
		steps: [
			`UPDATE list_entries SET taken_out = 1 WHERE ${itsPlaces}`,
			`UPDATE meal_people SET not_there = 1 WHERE ${itsGuests}`,
			`UPDATE meal_parts SET taken_out = 1 WHERE ${itsMeal}`,
			handle,
		],
	},
	close: {
		about: "report",
		look: reported,
		says: ({ handled_at, name, ...rest }) =>
			handled_at === null
				? {
						will: `Closes every report of this, and changes nothing else of ${tidy(name)}’s. Photos that were hidden because of them show again.${holdFirst(rest)}`,
					}
				: { cannot: "That report is closed already." },
		steps: [handle],
	},
	"rename-list": {
		about: "report",
		look: reported,
		says: ({ list_name, name, ...rest }) =>
			list_name === null
				? notAList
				: {
						will: `Changes the name of ${tidy(name)}’s list “${tidy(list_name)}” to “${newName}”. They can change it again. The report is closed.${holdFirst(rest)}`,
					},
		steps: [`UPDATE lists SET name = '${newName}' WHERE ${itsList}`, handle],
	},
	"make-private": {
		about: "report",
		look: reported,
		says: ({ list_name, audience, name, ...rest }) =>
			list_name === null
				? notAList
				: audience === "me"
					? { cannot: "Only its owner can see that list already. Close the report instead." }
					: {
							will: `Makes ${tidy(name)}’s list “${tidy(list_name)}” “Only me”, so nobody else can open it, and stops its unused links. They can share it again. The report is closed.${holdFirst(rest)}`,
						},
		// The same as when its owner does it, in `server/src/lists.ts`.
		steps: [
			`DELETE FROM list_links WHERE list_id = (SELECT id FROM lists WHERE ${itsList})`,
			`UPDATE list_people SET shown = NULL
				WHERE list_id = (SELECT id FROM lists WHERE ${itsList})`,
			`UPDATE lists SET audience = 'me' WHERE ${itsList}`,
			handle,
		],
	},
	"remove-photo": {
		about: "report",
		look: reported,
		says: ({ list_id, entry_id, photo, name, ...rest }) =>
			list_id !== null || entry_id !== null
				? { cannot: "That report isn’t about a person." }
				: photo === null
					? { cannot: "They have no profile photo any more. Close the report instead." }
					: {
							will: `Takes the photo ${tidy(name)} has now off their profile and deletes it, for good. They can add another. What is held of theirs is copied first. The report is closed.${holdFirst(rest)}`,
						},
		// The server deletes the file, in `deleteRemoved`.
		steps: [
			`INSERT INTO removed_photos (key, person_id) SELECT photo, id FROM people
				WHERE id = (SELECT person_id FROM reports WHERE id = ?1) AND photo IS NOT NULL
				ON CONFLICT DO NOTHING`,
			"UPDATE people SET photo = NULL WHERE id = (SELECT person_id FROM reports WHERE id = ?1)",
			handle,
		],
	},
	hold: {
		about: "report",
		look: toHold,
		says: ({ is_held, is_over, is_gone, has_copy, name, kept, entry_id, comment_id }) =>
			is_held
				? {
						cannot: is_over
							? "You released that report, and what was held is being deleted. Try again tomorrow."
							: "That report is held already.",
					}
				: is_gone
					? {
							will: `Keeps what is held of this report of ${tidy(name)} for a year. The account is gone, so this is all there is.`,
						}
					: {
							will: `Keeps this report for a year, with what it is about, ${tidy(name)}’s account and what they did in the two weeks before. It stays if the report is closed, or the account is deleted. Nobody can see it in the app.${
								kept === null && !has_copy && entry_id !== null && comment_id === null
									? " The first copy of the visit is gone, so this takes what is there now."
									: ""
							}`,
						},
		steps: holdSteps,
		proof: `SELECT 1 FROM held_reports AS held WHERE id = ?1 AND NOT ${isByItself}`,
	},
	sent: {
		about: "held report",
		more: { isGood: /^[\w./:#-]{1,100}$/, wants: "the reference on the receipt" },
		look: heldOne,
		says: ({ sent, is_short, goes }) => ({
			will:
				sent === null
					? `${is_short ? `It was only held by itself until ${goes}, so this first does what hold does. ` : ""}Writes down that you sent this report today, under that reference. What is held goes a year from now, and the reference after five.`
					: `Changes the reference of the report you sent on ${sent}. The dates stay the same.`,
		}),
		// Holding changes nothing if that is done, and forgetting it could lose what we have to keep.
		steps: [
			...holdSteps,
			`UPDATE held_reports SET reference = ?2,
				until = iif(sent_at IS NULL, unixepoch('now', '+1 year'), until),
				sent_at = coalesce(sent_at, unixepoch()) WHERE id = ?1`,
		],
		proof: "SELECT 1 FROM held_reports WHERE id = ?1 AND sent_at IS NOT NULL",
	},
	release: {
		about: "held report",
		look: heldOne,
		says: ({ sent, goes }) =>
			sent === null
				? {
						will: "Stops holding this report, because it didn’t have to be sent to anyone. What was held is deleted within a day, for good.",
					}
				: {
						cannot: `That report was sent on ${sent}, so the law asks us to keep it for a year. It goes by itself on ${goes}.`,
					},
		steps: ["UPDATE held_reports SET until = unixepoch() WHERE id = ?1 AND sent_at IS NULL"],
	},
	suspend: {
		about: "person",
		look: someone,
		says: (found) =>
			found.for_good === null
				? { will: `Suspends ${exactly(found)}. ${whatStops(found)} You can undo it.` }
				: { cannot: `They are ${found.for_good ? "banned" : "suspended"} already.` },
		steps: [
			`INSERT INTO suspensions (person_id, reason, until, note)
			SELECT id, ${answered("reason")}, unixepoch('now', '+' || ${answered("days")} || ' days'),
				${answered("note")} FROM people WHERE id = ?1
			ON CONFLICT DO NOTHING`,
		],
		why: { canEnd: true },
	},
	ban: {
		about: "person",
		look: someone,
		says: (found) =>
			found.for_good === 1
				? { cannot: "They are banned already." }
				: { will: `Bans ${exactly(found)}. ${whatStops(found)} You can undo it.` },
		steps: [
			`INSERT INTO suspensions (person_id, for_good, reason, note)
			SELECT id, 1, ${answered("reason")}, ${answered("note")} FROM people WHERE id = ?1
			ON CONFLICT DO UPDATE SET for_good = 1, until = NULL,
				reason = coalesce(excluded.reason, reason), note = coalesce(excluded.note, note)`,
		],
		why: { canEnd: false },
	},
	lift: {
		about: "person",
		look: someone,
		says: ({ for_good, ...found }) =>
			for_good === null
				? { cannot: "They aren’t suspended." }
				: {
						will: `Lets ${exactly(found)} share again. What they shared before comes back as it is in their diary now.`,
					},
		steps: ["DELETE FROM suspensions WHERE person_id = ?1"],
	},
	"show-photo": {
		about: "photo",
		look: flagged,
		says: ({ name, state, urgent }) =>
			state === "flagged"
				? {
						will: `${urgent === null ? "" : `Report ${urgent} about them says that a child may be in danger, and it is still open. Look at that first, and if this may be the sexual abuse of a child, stop here. `}Lets the people ${tidy(name)} shares with see this photo. Another picture in its place is checked again.`,
					}
				: notFlagged,
		steps: [
			`UPDATE photo_checks SET state = 'clear', asked_at = NULL, decided_at = unixepoch()
				WHERE id = ?1 AND state = 'flagged'`,
		],
	},
	"keep-hidden": {
		about: "photo",
		look: flagged,
		says: ({ name, state, decided_at }) =>
			state !== "flagged"
				? notFlagged
				: decided_at === null
					? {
							will: `Leaves this photo of ${tidy(name)}’s hidden, and takes it off the list. The app tells them, and they can’t ask about it again. You can still change this.`,
						}
					: { cannot: "You kept that photo hidden already." },
		steps: [
			`UPDATE photo_checks SET asked_at = NULL, decided_at = unixepoch()
				WHERE id = ?1 AND state = 'flagged'`,
		],
	},
	"hide-photo": {
		about: "photo",
		look: flagged,
		says: ({ name, state, decided_at }) =>
			state === "clear" && decided_at !== null
				? {
						will: `Hides this photo of ${tidy(name)}’s again, from them too. The app tells them, and they can’t ask about it again. You can still change this.`,
					}
				: { cannot: "That isn’t a photo that you let others see." },
		steps: [
			`UPDATE photo_checks SET state = 'flagged', decided_at = unixepoch()
				WHERE id = ?1 AND state = 'clear' AND decided_at IS NOT NULL`,
		],
	},
	"check-photos": {
		about: "setting",
		look: `SELECT ?1 AS wanted, EXISTS (SELECT 1 FROM photo_checking) AS is_on
			WHERE ?1 IN ('on', 'off')`,
		says: ({ wanted, is_on }) =>
			(wanted === "on") === Boolean(is_on)
				? { cannot: `Checking photos is ${tidy(wanted)} already.` }
				: wanted === "on"
					? {
							will: "Sends every photo that is shared from now on, and those shared before one by one, to Google to be checked. New ones stay hidden from others until then, and for as long as the server has no GOOGLE_VISION_KEY. The privacy page must say so first.",
						}
					: {
							will: "Stops checking photos. Others see at once those that still wait. What was flagged stays hidden. The privacy page says that we check them, so change it first if this is for good.",
						},
		steps: [
			"INSERT INTO photo_checking (only) SELECT 1 WHERE ?1 = 'on' ON CONFLICT DO NOTHING",
			"DELETE FROM photo_checking WHERE ?1 = 'off'",
		],
	},
	"let-back": {
		about: "sign-in",
		look: "SELECT hash FROM banned_sign_ins WHERE hash = ?1",
		says: () => ({ will: "Lets this sign-in make a new account again. The old one stays gone." }),
		// Someone can have two ways to sign in, one from Apple and one from Google. Both had one account.
		steps: [
			`DELETE FROM banned_sign_ins WHERE hash = ?1
				OR code = (SELECT code FROM banned_sign_ins WHERE hash = ?1)`,
		],
	},
};

type Doing = {
	id: string;
	/** What the action needs beside the ID, such as a reference. */
	more?: string;
	via: "page" | "command";
	/** The report or photo it was done on, if `id` is a person. "on" or "off" for a setting. */
	doneOn?: string;
};

/**
 * All that a command runs, in one go: what it does, a line in the log, and its proof last. The log only
 * says what, when and on which report or photo, and only if it worked.
 */
export function stepsOf(name: string, command: Command, { id, more = "", via, doneOn }: Doing) {
	const { about, steps, proof } = command;
	const isNamed = ["report", "held report", "photo", "setting"].includes(about);
	return [
		...steps.map((sql) => ({ sql, params: sql.includes("?2") ? [id, more] : [id] })),
		{
			sql: `INSERT INTO safety_log (action, about, via) SELECT ?2, nullif(?3, ''), ?4
				WHERE ?1 = ?1${proof ? ` AND EXISTS (${proof})` : ""}`,
			params: [id, name, doneOn ?? (isNamed ? id : ""), via],
		},
		...(proof ? [{ sql: proof, params: [id] }] : []),
	];
}

/** Whether it worked, from the answer to `stepsOf`. */
export const hasWorked = ({ proof }: Command, results: Array<Array<Row>>) =>
	!proof || Boolean(results.at(-1)?.length);
export const didNotWork = "That didn’t work: it went in the meantime.";

/** Lets those share again whose suspension is over. */
export const endSuspensions = (db: D1Database) =>
	db.prepare("DELETE FROM suspensions WHERE until <= unixepoch()");

/** Lets go of what we wrote down about our own actions, after a year. */
export const forgetLog = (db: D1Database) =>
	db.prepare("DELETE FROM safety_log WHERE done_at <= unixepoch('now', '-1 year')");
