import { Hono } from "hono";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { exactKindOf } from "./exact-kind.ts";
import { hashOf, newKey } from "./keys.ts";
import { notTooMuch, notTooOften } from "./not-too-often.ts";
import { isSuspended } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";
import { isSwitchedOff } from "./switched-off.ts";
import { canBeThen, cluesOpen, isDay, isTime, staysFor, timeInUK } from "./surprise-times.ts";

// Surprise dinners. Someone plans one in the app and sends a link. The guest opens it in a browser, on
// the page in `surprise-page.ts`, without an account. The place never leaves this server for the guest
// before dinner time: `invitationFrom` is the only thing that writes to them, and names what they get.
// Nothing here is logged, because it is what people wrote: see `log.ts`.

/** Those whose dinner is still to come. Only a guard against misuse. */
const mostOpen = 20;
/** With those that were, so that nobody can fill the database with dinners a minute away. */
const mostInAll = 100;
const longest = { guest: 30, meet: 60, clue: 80, guess: 40 };
/** The app takes these from the map data, so they only stop someone from filling our storage. */
const longestOfPlace = { name: 200, address: 300, kind: 50, overtureId: 100 };

type Position = { longitude: number; latitude: number };
/** As visits have it. */
export type Place = {
	name: string;
	address?: string;
	kind?: string;
	exactKind?: string;
	overtureId?: string;
	position?: Position;
};
type Surprise = {
	guest: string;
	place: Place;
	on: string;
	at: string;
	meet: string;
	clues: [string, string, string];
	extra: string;
};
type ClueNumber = 1 | 2 | 3;
type Guess = { text: string; clue: ClueNumber };
export type Invitation = {
	guest: string;
	from: string;
	on: string;
	at: string;
	meet: string;
	startsAt: string;
	ends: string;
	clues: Array<{ text: string } | { opensAt: string }>;
	hasExtra: boolean;
	extra?: string;
	guesses: Array<Guess>;
	mayGuess: boolean;
	place?: Place;
};
/** `starts` is in seconds, as in the database. */
type Row = { id: string; body: string; guesses: string; starts: number };
type Found = Row & { from: string | null };

/** Anything but "on" in cloudflare.config.ts is off, and then only a deploy can switch it on. */
export const areSurprisesSet = (env: Cloudflare.Env) => env.SURPRISES === "on";

/** Whether people can use it. Fails with the database, so that nobody hears "off" when it is only busy. */
export const hasSurprises = async (env: Cloudflare.Env) =>
	areSurprisesSet(env) && !(await isSwitchedOff("surprises", env.DB));

const whenOn: MiddlewareHandler<SignedIn> = async (c, next) =>
	(await hasSurprises(c.env)) ? next() : c.notFound();

export const surprises = new Hono<SignedIn>();
surprises.use("/surprises/*", whenOn, noStore);

export const upTo = (maxSize: number) =>
	bodyLimit({ maxSize, onError: (c) => c.json({ error: "too_large" }, 413) });
const smallBody = upTo(8 * 1024);
const tinyBody = upTo(1024);

const inSeconds = (time: number) => Math.floor(time / 1000);
/** The latest start of a dinner whose link no longer works. */
const isOver = (now: number) => inSeconds(now - staysFor);

surprises.post("/surprises", signedIn, notTooMuch, smallBody, async (c) => {
	const now = Date.now();
	const { surprise, problem } = surpriseFrom(await bodyOf(c), now);
	if (!surprise) {
		return c.json({ error: problem }, 400);
	}
	const [id, code] = [crypto.randomUUID(), newKey()];
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO surprises (id, planner_id, code_hash, starts_at, body) SELECT ?1, ?2, ?3, ?4, ?5
		WHERE (SELECT count(*) FROM surprises WHERE planner_id = ?2 AND starts_at > ?6) < ${mostOpen}
			AND (SELECT count(*) FROM surprises WHERE planner_id = ?2) < ${mostInAll}`,
	)
		.bind(
			id,
			c.get("personId"),
			await hashOf(code),
			startOf(surprise),
			JSON.stringify(surprise),
			inSeconds(now),
		)
		.run();
	return meta.changes ? c.json({ id, code }, 201) : c.json({ error: "too_many" }, 409);
});

/** Those of this person that aren't over, with what the guest guessed. */
surprises.get("/surprises", signedIn, async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT id, body, guesses, starts_at AS starts FROM surprises
		WHERE planner_id = ? AND starts_at > ? ORDER BY starts_at, id`,
	)
		.bind(c.get("personId"), isOver(Date.now()))
		.all<Row>();
	return c.json({
		surprises: results.map((row) => ({
			id: row.id,
			...read<Surprise>(row.body),
			guesses: guessesOf(row),
			ends: endOf(row),
		})),
	});
});

/** Changes a plan before dinner. The link and the guesses stay. */
surprises.put("/surprises/:id", signedIn, notTooMuch, smallBody, async (c) => {
	const now = Date.now();
	const { surprise, problem } = surpriseFrom(await bodyOf(c), now);
	if (!surprise) {
		return c.json({ error: problem }, 400);
	}
	const mine = [c.req.param("id"), c.get("personId")];
	const { meta } = await c.env.DB.prepare(
		`UPDATE surprises SET body = ?3, starts_at = ?4
		WHERE id = ?1 AND planner_id = ?2 AND starts_at > ?5`,
	)
		.bind(...mine, JSON.stringify(surprise), startOf(surprise), inSeconds(now))
		.run();
	if (meta.changes) {
		return c.body(null, 204);
	}
	const isThere = await c.env.DB.prepare("SELECT 1 FROM surprises WHERE id = ? AND planner_id = ?")
		.bind(...mine)
		.first();
	return isThere ? c.json({ error: "too_late" }, 409) : noSurprise(c);
});

surprises.delete("/surprises/:id", signedIn, notTooMuch, async (c) => {
	const { meta } = await c.env.DB.prepare("DELETE FROM surprises WHERE id = ? AND planner_id = ?")
		.bind(c.req.param("id"), c.get("personId"))
		.run();
	return meta.changes ? c.body(null, 204) : noSurprise(c);
});

const noSurprise = (c: Context) => c.json({ error: "no_surprise" }, 404);
/** Always the same, so that trying a code tells nobody whether there was ever a dinner. */
const gone = (c: Context) => c.json({ error: "gone" }, 404);

/**
 * What the guest may know now. The code is the proof, so it works without signing in. Anyone can send
 * `inApp`, so it doesn't protect the extra clue. That is a treat for those with the app, and no secret.
 */
surprises.post("/surprises/look", notTooOften, tinyBody, async (c) => {
	const now = Date.now();
	const { code, inApp } = await bodyOf(c);
	const found = await findBy(c, code, now);
	return found ? c.json(invitationFrom(found, now, inApp === true)) : gone(c);
});

/** Goes with the latest open clue that has no guess. */
surprises.post("/surprises/guess", notTooOften, tinyBody, async (c) => {
	const now = Date.now();
	const { code, text } = await bodyOf(c);
	const guess = wordsFrom(text, longest.guess);
	if (!guess) {
		return c.json({ error: "invalid_guess" }, 400);
	}
	const found = await findBy(c, code, now);
	if (!found) {
		return gone(c);
	}
	const clue = clueToGuess(found, now);
	// Of two at the same moment, only the first is kept.
	const guesses =
		clue &&
		(await c.env.DB.prepare(
			`UPDATE surprises SET guesses = json_set(guesses, ?2, ?3)
			WHERE id = ?1 AND json_type(guesses, ?2) IS NULL AND starts_at > ?4 RETURNING guesses`,
		)
			.bind(found.id, `$."${clue}"`, guess, inSeconds(now))
			.first<string>("guesses"));
	return guesses
		? c.json(invitationFrom({ ...found, guesses }, now, false))
		: c.json({ error: "guessed" }, 409);
});

/**
 * Deletes those that ended. The privacy page says within a day. The live server runs this three times a
 * day, at most 12 hours apart, so that stays true when one of them fails.
 */
export const forgetSurprises = (db: D1Database, now = Date.now()) =>
	db.prepare("DELETE FROM surprises WHERE starts_at <= ?").bind(isOver(now)).run();

/** One whose planner we stopped is as gone as one that never was. */
async function findBy(c: Context<SignedIn>, code: unknown, now: number) {
	if (typeof code !== "string" || !/^[\w-]{43}$/.test(code)) {
		return null;
	}
	return c.env.DB.prepare(
		`SELECT surprises.id, body, guesses, starts_at AS starts, people.name AS "from"
		FROM surprises JOIN people ON people.id = planner_id
		WHERE code_hash = ? AND starts_at > ? AND NOT ${isSuspended("planner_id")}`,
	)
		.bind(await hashOf(code), isOver(now))
		.first<Found>();
}

/** Everything that a guest ever gets. Name each thing here, and never pass on the whole plan. */
function invitationFrom(found: Found, now: number, inApp: boolean): Invitation {
	const { guest, on, at, meet, clues, extra, place } = read<Surprise>(found.body);
	const opens = cluesOpen(on);
	return {
		guest,
		from: found.from ?? "",
		on,
		at,
		meet,
		startsAt: new Date(found.starts * 1000).toISOString(),
		ends: endOf(found),
		clues: clues.flatMap((text, index) => {
			const opensAt = opens[index] ?? 0;
			return text === ""
				? []
				: [opensAt <= now ? { text } : { opensAt: new Date(opensAt).toISOString() }];
		}),
		hasExtra: extra !== "",
		...(inApp && extra !== "" && { extra }),
		guesses: guessesOf(found),
		mayGuess: clueToGuess(found, now) !== undefined,
		...(isDinnerTime(found, now) && { place }),
	};
}

const isDinnerTime = ({ starts }: Row, now: number) => now >= starts * 1000;

/** The latest clue that is open and has no guess, until the lid is off. */
function clueToGuess(row: Row, now: number) {
	if (isDinnerTime(row, now)) {
		return undefined;
	}
	const { on, clues } = read<Surprise>(row.body);
	const opens = cluesOpen(on);
	const guessed = new Set(guessesOf(row).map(({ clue }) => clue));
	return ([3, 2, 1] as const).find(
		(clue) => clues[clue - 1] !== "" && (opens[clue - 1] ?? 0) <= now && !guessed.has(clue),
	);
}

function guessesOf({ guesses }: Row): Array<Guess> {
	const kept = read<Partial<Record<ClueNumber, string>>>(guesses);
	return ([1, 2, 3] as const).flatMap((clue) => {
		const text = kept[clue];
		return text === undefined ? [] : [{ text, clue }];
	});
}

const endOf = ({ starts }: Row) => new Date(starts * 1000 + staysFor).toISOString();
const startOf = ({ on, at }: Surprise) => inSeconds(timeInUK(on, at));

/** Only for what this file wrote to the database, which checked it first. */
function read<Kept>(text: string): Kept {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion
	return JSON.parse(text) as Kept;
}

/** What someone sent. Anything could be in it until it is checked. */
type Sent = {
	guest?: unknown;
	place?: unknown;
	on?: unknown;
	at?: unknown;
	meet?: unknown;
	clues?: unknown;
	extra?: unknown;
	name?: unknown;
	address?: unknown;
	kind?: unknown;
	exactKind?: unknown;
	overtureId?: unknown;
	position?: unknown;
	longitude?: unknown;
	latitude?: unknown;
	code?: unknown;
	inApp?: unknown;
	people?: unknown;
	from?: unknown;
	text?: unknown;
};

export async function bodyOf(c: Context<SignedIn>): Promise<Sent> {
	return fieldsOf(await c.req.json().catch(() => undefined));
}
const fieldsOf = (value: unknown): Sent =>
	typeof value === "object" && value !== null ? { ...value } : {};

/** The words without needless spaces. Undefined when they are too long, or not words at all. */
export function wordsFrom(value: unknown, most: number) {
	const tidy = typeof value === "string" ? value.replaceAll(/\s+/g, " ").trim() : undefined;
	return tidy !== undefined && tidy.length <= most ? tidy : undefined;
}

type Checked = { surprise: Surprise; problem?: never } | { surprise?: never; problem: string };

function surpriseFrom(sent: Sent, now: number): Checked {
	const { on, at } = sent;
	const guest = wordsFrom(sent.guest, longest.guest);
	const meet = wordsFrom(sent.meet, longest.meet);
	const extra = wordsFrom(sent.extra, longest.clue);
	const place = placeFrom(sent.place);
	const clues = Array.isArray(sent.clues)
		? sent.clues.map((clue) => wordsFrom(clue, longest.clue))
		: [];
	const [first, second, third] = clues;
	if (
		!guest ||
		!meet ||
		extra === undefined ||
		!place ||
		clues.length !== 3 ||
		!first ||
		second === undefined ||
		third === undefined ||
		typeof on !== "string" ||
		!isDay(on) ||
		typeof at !== "string" ||
		!isTime(at)
	) {
		return { problem: "invalid_surprise" };
	}
	return canBeThen(on, at, now)
		? { surprise: { guest, place, on, at, meet, clues: [first, second, third], extra } }
		: { problem: "invalid_time" };
}

export function placeFrom(sent: unknown): Place | undefined {
	const fields = fieldsOf(sent);
	const name = wordsFrom(fields.name, longestOfPlace.name);
	if (!name) {
		return undefined;
	}
	const place: Place = { name };
	for (const field of ["address", "kind", "overtureId"] as const) {
		if (fields[field] !== undefined) {
			const words = wordsFrom(fields[field], longestOfPlace[field]);
			if (words === undefined) {
				return undefined;
			}
			place[field] = words;
		}
	}
	const exactKind = exactKindOf({ kind: place.kind, exactKind: fields.exactKind });
	if (exactKind !== undefined) {
		place.exactKind = exactKind;
	}
	if (fields.position !== undefined) {
		place.position = positionFrom(fields.position);
		if (!place.position) {
			return undefined;
		}
	}
	return place;
}

function positionFrom(sent: unknown): Position | undefined {
	const { longitude, latitude } = fieldsOf(sent);
	return typeof longitude === "number" &&
		typeof latitude === "number" &&
		Math.abs(longitude) <= 180 &&
		Math.abs(latitude) <= 90
		? { longitude, latitude }
		: undefined;
}
