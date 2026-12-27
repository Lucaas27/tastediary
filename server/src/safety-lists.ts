// What waits for us and what is held, for the commands in `server/safety/` and the owner's page alike.

import { hasCode } from "./account-code.ts";
import { photosFor } from "./photo-checks.ts";
import { isPhotoWaiting, shownVisits } from "./public-lists.ts";
import { hiddenPhotos, isByItself } from "./hold.ts";

export type Row = Record<string, string | number | null>;

/** The reason that comes first. See `reports.ts`. */
export const inDanger = "child_in_danger";

/** Someone else wrote it, so nothing in it may steer the terminal. */
export const tidy = (text: string | number | null) =>
	String(text ?? "someone without a name").replaceAll(/\p{C}+/gu, " ");

/** Whether report `reports.id` is held by hand, and until when the server holds it by itself. */
export const howHeld = `EXISTS (SELECT 1 FROM held_reports AS held WHERE held.id = reports.id
		AND NOT ${isByItself}) AS is_held,
	(SELECT date(until, 'unixepoch') FROM held_reports AS held WHERE held.id = reports.id
		AND ${isByItself} AND until > unixepoch()) AS held_until`;

/**
 * Whether nobody may be offered a photo of `who`, whichever report it came with: someone said that a
 * child may be in danger and we haven't closed that, or something of theirs is held. Name the table in
 * `who`, or it would be read as a column of the tables here.
 */
export const mayNotBeSeen = (who: string) => `(EXISTS (SELECT 1 FROM reports AS grave
		WHERE grave.person_id = ${who} AND grave.reason = '${inDanger}' AND grave.handled_at IS NULL)
	OR EXISTS (SELECT 1 FROM held_reports AS grave
		WHERE grave.person_id = ${who} AND grave.until > unixepoch()))`;

/** The first open report that a child may be in danger, about the author of a photo in `photo_checks`. */
export const urgentAbout = `(SELECT reports.id FROM reports WHERE reports.person_id = photo_checks.person_id
	AND reason = '${inDanger}' AND handled_at IS NULL ORDER BY created_at LIMIT 1) AS urgent`;

/** What we need to know of each report, for those that match `which`. The urgent ones come first. */
export const reportsThat = (
	which: string,
) => `SELECT reports.*, people.name, people.code, datetime(reports.created_at, 'unixepoch') AS sent,
	(SELECT count(*) FROM reports AS other WHERE other.person_id = reports.person_id) AS about_them,
	(SELECT iif(for_good, ', banned', ', suspended') FROM suspensions
		WHERE person_id = reports.person_id) AS stopped,
	kept ->> '$.visit.place.name' AS place,
	(SELECT group_concat(value, ', ') FROM json_each(kept, '$.visit.dishes')) AS dishes,
	(SELECT group_concat(value, char(10)) FROM json_each(kept, '$.photos')) AS photos,
	(SELECT kind FROM diary WHERE person_id = reports.person_id AND id = reports.entry_id) AS kind,
	${mayNotBeSeen("reports.person_id")} AS is_unseen,
	${hiddenPhotos} AS hidden,
	${howHeld}
	FROM reports JOIN people ON people.id = person_id
	WHERE ${which} ORDER BY reason <> '${inDanger}', reports.created_at, reports.id`;

export const waiting = reportsThat("handled_at IS NULL");

/** What a report is about, what we can do about that, and whether it was gone when the report came. */
export function subjectOf({ comment_id, entry_id, list_id, kind, words, kept, place }: Row) {
	const [what, actions]: [string, Array<string>] =
		comment_id !== null
			? ["A comment", ["delete-comment"]]
			: entry_id !== null
				? [kind === "want" ? "A place to try" : "A visit", ["take-out"]]
				: list_id !== null
					? ["The name of a list", ["rename-list", "make-private"]]
					: ["A person", ["remove-photo"]];
	const isGone =
		comment_id !== null || (entry_id === null && list_id !== null)
			? words === null
			: entry_id !== null && kept !== null && place === null;
	return { what, actions, isGone };
}

/** Urgent reports whose account was deleted before we looked, so that they don't go unseen. */
export const withoutAccount = `SELECT id, date(until, 'unixepoch') AS goes FROM held_reports AS held
	WHERE ${isByItself} AND until > unixepoch() AND NOT EXISTS (SELECT 1 FROM reports WHERE id = held.id)
	ORDER BY held_at, id`;

export const holds = `SELECT id, date(held_at, 'unixepoch') AS held, date(until, 'unixepoch') AS goes, reference,
			${isByItself} AS is_short, until <= unixepoch() AS is_over, date(sent_at, 'unixepoch') AS sent, date(sent_at, 'unixepoch', '+5 years') AS ends, person_id,
			(SELECT body ->> '$.name' FROM held_things WHERE report_id = held.id
				AND what = 'account') AS name,
			(SELECT count(*) FROM held_files WHERE report_id = held.id AND state = 'waiting') AS waiting
			FROM held_reports AS held ORDER BY held_at, id`;

/** Accounts, for us to find one. Only what tells two apart, and nothing from anyone's diary. */
const peopleThat = (
	which: string,
) => `SELECT people.id, people.name, people.code, people.created_at,
	(SELECT group_concat(provider, ', ' ORDER BY provider) FROM sign_ins WHERE person_id = people.id) AS ways,
	(SELECT count(*) FROM lists WHERE owner_id = people.id AND audience <> 'me') AS lists,
	(SELECT count(*) FROM reports WHERE person_id = people.id) AS reports,
	suspensions.for_good, suspensions.since, suspensions.reason, suspensions.until, suspensions.note
	FROM people LEFT JOIN suspensions ON suspensions.person_id = people.id
	WHERE ${which} ORDER BY people.created_at DESC, people.id`;
export const peopleOnAPage = 25;
/** Which accounts the page can show. */
export const whichPeople = ["everyone", "reported", "suspended", "banned"] as const;
export type WhichPeople = (typeof whichPeople)[number];
const areThey: Record<WhichPeople, string> = {
	everyone: "1",
	reported: "EXISTS (SELECT 1 FROM reports WHERE person_id = people.id)",
	suspended: "suspensions.for_good = 0",
	banned: "suspensions.for_good = 1",
};
const isNamed = `(?1 = '' OR instr(lower(people.name), lower(?1)) OR ${hasCode("?1")})`;
/** The newest first, whose name has ?1 in it, after the first ?2 of them. */
export const peopleNamed = (which: WhichPeople) =>
	`${peopleThat(`${isNamed} AND ${areThey[which]}`)} LIMIT ${peopleOnAPage} OFFSET CAST(?2 AS INTEGER)`;
/** How many there are of each, whose name has ?1 in it. */
export const countPeople = `SELECT ${whichPeople
	.map((which) => `count(*) FILTER (WHERE ${areThey[which]}) AS ${which}`)
	.join(", ")}
	FROM people LEFT JOIN suspensions ON suspensions.person_id = people.id WHERE ${isNamed}`;
/** Accounts that we banned and that were then deleted, each once, whichever ways it had to sign in. */
export const bannedSignIns = `SELECT min(hash) AS hash, max(created_at) AS created_at, code, reason
	FROM banned_sign_ins GROUP BY coalesce(code, hash) ORDER BY created_at DESC, hash`;
export const personWith = peopleThat("people.id = ?1");
/** Nobody: whoever looks as this sees what a stranger does. */
export const stranger = "";
const isListNamed = `listed.audience = 'public' AND (?2 = '' OR instr(lower(listed.name), lower(?2))
	OR instr(lower(owner.name), lower(?2)))`;
/** Public lists with ?2 in their name or their owner's, the newest first, after the first ?3. ?1 is `stranger`. */
export const listsNamed = `SELECT found.*,
	(SELECT count(*) ${shownVisits} AND lists.id = found.id) AS visits,
	(SELECT count(*) FROM reports WHERE list_id = found.id AND handled_at IS NULL) AS reports
	FROM (SELECT listed.id, listed.name, owner.name AS owner, listed.created_at, suspensions.for_good, suspensions.since
		FROM lists AS listed JOIN people AS owner ON owner.id = listed.owner_id
		LEFT JOIN suspensions ON suspensions.person_id = owner.id
		WHERE ${isListNamed} ORDER BY listed.created_at DESC, listed.id
		LIMIT ${peopleOnAPage} OFFSET CAST(?3 AS INTEGER)) AS found
	ORDER BY found.created_at DESC, found.id`;
export const countLists = `SELECT count(*) AS lists FROM lists AS listed
	JOIN people AS owner ON owner.id = listed.owner_id WHERE ${isListNamed} AND ?1 = ''`;
/** Public list ?2, and how many visits a stranger sees in it. */
export const listWith = `SELECT listed.id, listed.name, listed.owner_id, owner.name AS owner, owner.code, listed.created_at,
	suspensions.since, (SELECT count(*) ${shownVisits} AND lists.id = listed.id) AS visits
	FROM lists AS listed JOIN people AS owner ON owner.id = listed.owner_id
	LEFT JOIN suspensions ON suspensions.person_id = owner.id
	WHERE listed.id = ?2 AND listed.audience = 'public' AND ?1 = ''`;
/** Photos that a stranger sees, and none of anyone who may have to do with a child in danger. */
const photosSeen = `iif(${isPhotoWaiting} OR ${mayNotBeSeen("entry.person_id")}, '[]', ${photosFor("?1")})`;
/** What a stranger sees in public list ?2, after the first ?3. */
export const visitsIn = `SELECT diary.person_id, diary.id, diary.body, ${photosSeen} AS photos,
	(SELECT name FROM people WHERE id = diary.person_id) AS who
	${shownVisits} AND lists.id = ?2 ORDER BY entry.added_at DESC, entry.person_id, entry.entry_id
	LIMIT ${peopleOnAPage} OFFSET CAST(?3 AS INTEGER)`;
/** The photos that a stranger sees of person ?3's visit ?4 in public list ?2. */
export const photosIn = `SELECT ${photosSeen} AS photos ${shownVisits} AND lists.id = ?2
	AND entry.person_id = ?3 AND entry.entry_id = ?4`;
export const openReportsOn = `SELECT id, created_at FROM reports WHERE list_id = ?1 AND handled_at IS NULL
	ORDER BY created_at DESC, id LIMIT 20`;

/** The reports about person ?1, the newest first. */
export const reportsAbout = `SELECT id, reason, created_at, handled_at FROM reports WHERE person_id = ?1
	ORDER BY created_at DESC, id LIMIT 20`;

/** All that is held of report ?1, without its photos. */
export const heldOf = `SELECT what, body FROM (SELECT rowid AS nth, what, body FROM held_things WHERE report_id = ?1
			UNION ALL SELECT 1 << 60, 'photo', json_object('name', name, 'state', state) FROM held_files
				WHERE report_id = ?1) ORDER BY nth, body`;

const photosThat = (
	which: string,
) => `SELECT photo_checks.id, person_id, people.name, said, state, decided_at, ${urgentAbout},
				datetime(asked_at, 'unixepoch') AS asked, asked_at, photo_checks.version,
				(SELECT iif(for_good, ', banned', ', suspended') FROM suspensions
					WHERE suspensions.person_id = photo_checks.person_id) AS stopped,
				${mayNotBeSeen("photo_checks.person_id")} AS is_unseen,
				iif(visit_id = '', photo_checks.photo,
					'people/' || person_id || '/visits/' || visit_id || '/' || photo_checks.photo) AS file
			FROM photo_checks JOIN people ON people.id = person_id
			WHERE ${which} ORDER BY asked_at, photo_checks.id`;
/** Photos that a computer hid, whose author asked us to look again. */
export const askedAgain = photosThat("asked_at IS NOT NULL AND state = 'flagged'");
/** Photo ?1, if it is one of those, or one that we decided about, so that we can change our mind. */
export const photoToDecide =
	photosThat(`photo_checks.id = ?1 AND ((asked_at IS NOT NULL AND state = 'flagged')
	OR (decided_at IS NOT NULL AND state IN ('flagged', 'clear')))`);
