import { Buffer } from "node:buffer";
import { Hono } from "hono";
import { fieldsOf, inList } from "./list-entries.ts";
import { openIndex, readLinks } from "./links-file.ts";
import type { Links } from "./links-file.ts";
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
// The free plan gives each request 10 ms to compute. So each request does a part, and says where the next
// one should start.

/** Of one list. Far more than people put in one by hand. */
const mostPlaces = 2000;

// For versions of the place files from before the links had a file of their own. See links-file.ts. The
// limits below are only for those, because there each square has to be opened.

/** Of one list, those with the most places first. A town is one to five, and inner London about 20. */
const mostSquares = 40;
const mostInRequest = 8;
/** Of compressed files, in one request. It takes about 2 ms on a Mac. */
const enoughBytes = 100 * 1024;
/** Only three squares in the UK are larger, all in the middle of London. Places there show what the phone has. */
const largestFile = 200 * 1024;

export const placeLinks = new Hono<SignedIn>();

const place = `diary.body ->> '$.place.overtureId' AS id,
	diary.body ->> '$.place.position.longitude' AS longitude,
	diary.body ->> '$.place.position.latitude' AS latitude`;
/**
 * Always the same one, so that the next request goes on where this one stopped. Places without an ID come
 * last, so that they don't use up the limit.
 */
const inOrder = `ORDER BY id DESC, longitude, latitude LIMIT ${mostPlaces}`;

/** Whatever a phone sent as the place of a visit. */
type Row = { id: unknown; longitude: unknown; latitude: unknown };

placeLinks.get("/lists/:list/place-links", noStore, signedIn, notTooManyLinks, async (c) => {
	const bound = [c.get("personId"), c.req.param("list")];
	const [list, rows] = await c.env.DB.batch<Row>([
		c.env.DB.prepare(`SELECT 1 FROM lists WHERE id = ?2 AND ${mayOpen}`).bind(...bound),
		c.env.DB.prepare(`SELECT DISTINCT ${place} ${inList} ${inOrder}`).bind(...bound),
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
		c.env.DB.prepare(`SELECT DISTINCT ${place} ${shownVisits} AND lists.id = ?2 ${inOrder}`).bind(
			...bound,
		),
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
		WHERE tag.other_id = ?1 AND ${maySeeMeal} ${inOrder}`,
	)
		.bind(c.get("personId"))
		.all<Row>();
	return c.json(await linksOf(c.env.PLACES, results, c.req.query("from")));
});

const answer = (links: Map<string, Links>, next?: number) => ({
	links: Object.fromEntries(links),
	next,
});

/**
 * The links of these places by ID, as the place files hold them, from number `from` on. `next` is where to
 * go on. A number says nothing about where anyone is, unlike a square's name.
 */
async function linksOf(bucket: R2Bucket, rows: Array<Row>, from = "0") {
	const squares = squaresOf(rows);
	const places = [...squares]
		.flatMap(([square, ids]) => [...ids].map((id) => ({ square, id })))
		.toSorted((a, b) => a.square - b.square);
	const start = /^\d{1,4}$/.test(from) ? Number(from) : places.length;
	const version = start < places.length ? await currentVersion(bucket) : undefined;
	if (!version) {
		return answer(new Map());
	}
	const folder = `versions/${version}`;
	const index = await openIndex(bucket, folder);
	if (!index) {
		return fromSquares(bucket, folder, squares, start);
	}
	const { links, next } = await readLinks(bucket, folder, index, places, start);
	return answer(links, next < places.length ? next : undefined);
}

/** The same from the squares themselves. Here a number counts squares. */
async function fromSquares(
	bucket: R2Bucket,
	folder: string,
	all: Map<number, Set<string>>,
	from: number,
) {
	const links = new Map<string, Links>();
	const squares = [...all]
		.toSorted(([a, one], [b, other]) => other.size - one.size || a - b)
		.slice(0, mostSquares);
	let next = from;
	const end = Math.min(squares.length, next + mostInRequest);
	// One at a time, so that only one is in memory.
	for (let bytes = 0; next < end; next += 1) {
		const [square, ids] = squares[next] ?? [0, new Set<string>()];
		try {
			const file = await bucket.get(`${folder}/${nameOf(square)}.json`);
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
	const squares = new Map<number, Set<string>>();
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
	return squares;
}

const across = 8192;

/** As `squareAt` in app/src/squares.ts, but as the number that the links file has for it. */
function squareAt(longitude: number, latitude: number) {
	const angle = (latitude * Math.PI) / 180;
	const column = Math.floor(((longitude + 180) / 360) * across);
	const row = Math.floor(((1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2) * across);
	return row * across + column;
}

/** What the file of a square is called. */
const nameOf = (square: number) => `${square % across}-${Math.floor(square / across)}`;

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
