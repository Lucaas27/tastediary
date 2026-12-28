import { Buffer } from "node:buffer";
import { Hono } from "hono";
import { fieldsOf, inList } from "./list-entries.ts";
import { mayOpen } from "./lists.ts";
import { notTooManyLinks } from "./not-too-often.ts";
import { isShown, shownVisits } from "./public-lists.ts";
import { maySeeMeal } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// The websites, menus, phone numbers and social pages of the places in a list, or in the meals someone
// is tagged in. The phone asks after it has the list, and says only which list, never which place it
// shows. They come from our own place files, never from what a person wrote. See
// docs/adr/2026-12-28-a-places-buttons-never-say-which-place.md.
//
// The free plan gives each request 10 ms to compute, and opening files takes nearly all of it. So each
// request opens a few, and says where the next one should start.

/** Of one list, those with the most places first. A town is one to five, and inner London about 20. */
const mostSquares = 40;
const mostInRequest = 8;
/** Of compressed files, in one request. It takes about 2 ms on a Mac. */
const enoughBytes = 100 * 1024;
/** Only three squares in the UK are larger, all in the middle of London. They are left out. */
const largestFile = 200 * 1024;

export const placeLinks = new Hono<SignedIn>();

const place = `diary.body ->> '$.place.overtureId' AS id,
	diary.body ->> '$.place.position.longitude' AS longitude,
	diary.body ->> '$.place.position.latitude' AS latitude`;

/** Whatever a phone sent as the place of a visit. */
type Row = { id: unknown; longitude: unknown; latitude: unknown };

placeLinks.get("/lists/:list/place-links", noStore, signedIn, notTooManyLinks, async (c) => {
	const bound = [c.get("personId"), c.req.param("list")];
	const [list, rows] = await c.env.DB.batch<Row>([
		c.env.DB.prepare(`SELECT 1 FROM lists WHERE id = ?2 AND ${mayOpen}`).bind(...bound),
		c.env.DB.prepare(`SELECT DISTINCT ${place} ${inList}`).bind(...bound),
	]);
	return list?.results.length
		? c.json(await linksOf(c.env.PLACES, rows?.results ?? [], c.req.query("from")))
		: c.json({ error: "no_list" }, 404);
});

placeLinks.get("/public/lists/:list/place-links", noStore, signedIn, notTooManyLinks, async (c) => {
	const bound = [c.get("personId"), c.req.param("list")];
	const [list, rows] = await c.env.DB.batch<Row>([
		c.env.DB.prepare(
			`SELECT 1 FROM lists JOIN list_people AS who ON who.list_id = lists.id
			WHERE ${isShown} AND lists.id = ?2 LIMIT 1`,
		).bind(...bound),
		c.env.DB.prepare(`SELECT DISTINCT ${place} ${shownVisits} AND lists.id = ?2`).bind(...bound),
	]);
	return list?.results.length
		? c.json(await linksOf(c.env.PLACES, rows?.results ?? [], c.req.query("from")))
		: c.json({ error: "no_list" }, 404);
});

/** Of all the meals at once, so that we don't hear which one is open. */
placeLinks.get("/meals/place-links", noStore, signedIn, notTooManyLinks, async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT DISTINCT ${place} FROM meal_people AS tag
		JOIN diary ON diary.person_id = tag.person_id AND diary.id = tag.visit_id
		WHERE tag.other_id = ?1 AND ${maySeeMeal}`,
	)
		.bind(c.get("personId"))
		.all<Row>();
	return c.json(await linksOf(c.env.PLACES, results, c.req.query("from")));
});

/** The phone knows how to read them. See app/src/link-format.ts. */
type Links = Array<unknown>;
const answer = (links: Map<string, Links>, next?: number) => ({
	links: Object.fromEntries(links),
	next,
});

/**
 * The links of these places by ID, as their rows in the place files hold them, from square number `from`
 * on. `next` is where to go on. A number says nothing about where anyone is, unlike a square's name.
 */
async function linksOf(bucket: R2Bucket, rows: Array<Row>, from = "0") {
	const links = new Map<string, Links>();
	const squares = squaresOf(rows);
	let next = /^\d{1,2}$/.test(from) ? Number(from) : squares.length;
	if (next >= squares.length) {
		return answer(links);
	}
	const version = await currentVersion(bucket);
	if (!version) {
		return answer(links);
	}
	const end = Math.min(squares.length, next + mostInRequest);
	// One at a time, so that only one is in memory.
	for (let bytes = 0; next < end; next += 1) {
		const [name, ids] = squares[next] ?? ["", new Set<string>()];
		try {
			const file = await bucket.get(`versions/${version}/${name}.json`);
			if (!file) {
				continue;
			}
			const isTooLarge = file.size > largestFile;
			const isEnough = bytes > 0 && bytes + file.size > enoughBytes;
			if (isTooLarge || isEnough) {
				await file.body.cancel();
				if (isTooLarge) {
					continue;
				}
				break;
			}
			bytes += file.size;
			for (const [id, packed] of await linksIn(file.body, ids)) {
				links.set(id, packed);
			}
		} catch {
			// The others are still worth having. Nothing is logged, because the error may name the square,
			// which says where someone goes.
		}
	}
	return answer(links, next < squares.length ? next : undefined);
}

async function currentVersion(bucket: R2Bucket) {
	const about: { version?: unknown } = fieldsOf(await (await bucket.get("current.json"))?.json());
	return typeof about.version === "string" ? about.version : undefined;
}

const isId = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
const idLength = 36;

/** The squares that these places are in, with the IDs to look for in each. People sent both. */
function squaresOf(rows: Array<Row>) {
	const squares = new Map<string, Set<string>>();
	for (const { id, longitude, latitude } of rows) {
		if (
			typeof id === "string" &&
			isId.test(id) &&
			typeof longitude === "number" &&
			typeof latitude === "number" &&
			Math.abs(longitude) < 180 &&
			Math.abs(latitude) <= 85
		) {
			const square = squareAt(longitude, latitude);
			squares.set(square, (squares.get(square) ?? new Set()).add(id));
		}
	}
	return [...squares]
		.toSorted(([a, one], [b, other]) => other.size - one.size || (a < b ? -1 : 1))
		.slice(0, mostSquares);
}

/** As `squareAt` in app/src/squares.ts, which names the files. */
function squareAt(longitude: number, latitude: number) {
	const across = 8192;
	const angle = (latitude * Math.PI) / 180;
	const column = Math.floor(((longitude + 180) / 360) * across);
	const row = Math.floor(((1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2) * across);
	return `${column}-${row}`;
}

/**
 * The links of these places in a compressed file. Making text and objects of a whole file takes twice as
 * long as opening it, so this only looks at how each row starts, and reads the rows it wants.
 */
async function linksIn(file: ReadableStream, ids: Set<string>) {
	const opened = file.pipeThrough(new DecompressionStream("gzip"));
	const bytes = Buffer.from(await new Response(opened).arrayBuffer());
	// One letter for each byte, so that a place in it is the same place in `bytes`.
	const text = bytes.toString("latin1");
	const links = new Map<string, Links>();
	const start = '["';
	for (let at = text.indexOf(start); at !== -1; at = text.indexOf(start, at + 1)) {
		const idEnds = at + start.length + idLength;
		const id = text.slice(at + start.length, idEnds);
		if (text[idEnds] === '"' && ids.has(id)) {
			const row: unknown = JSON.parse(bytes.toString("utf8", at, endOf(text, at)));
			// The tenth value of a row. See `PlaceRow` in app/src/squares.ts.
			const packed: unknown = Array.isArray(row) ? row[9] : undefined;
			if (Array.isArray(packed)) {
				links.set(id, packed);
			}
		}
	}
	return links;
}

/** Where the array that starts there ends. */
function endOf(text: string, start: number) {
	let depth = 0;
	let isInText = false;
	for (let at = start; at < text.length; at += 1) {
		const letter = text[at];
		if (isInText) {
			if (letter === "\\") {
				at += 1;
			} else if (letter === '"') {
				isInText = false;
			}
		} else if (letter === '"') {
			isInText = true;
		} else if (letter === "[") {
			depth += 1;
		} else if (letter === "]") {
			depth -= 1;
			if (depth === 0) {
				return at + 1;
			}
		}
	}
	return text.length;
}
