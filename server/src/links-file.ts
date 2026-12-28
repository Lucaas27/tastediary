import { Buffer } from "node:buffer";

// The links of every place in the UK on their own, which the monthly job writes next to the squares.
// place-data/src/links-file.ts says how. Reading parts of it takes far less work than opening squares.

/** What we know of a place that a person put in a list: its square as a number, and its ID. */
export type Wanted = { square: number; id: string };
/** As in a place file. The phone knows how to read them. See app/src/link-format.ts. */
export type Links = Array<unknown>;

// The free plan gives a request 10 ms to compute, and most of it goes to taking in what was read. With these,
// the longest took under 4 ms on a Mac. See the numbers in the decision that place-links.ts names.
/** Squares close to each other share a read of up to this many bytes. One square may be a little more. */
const longestRead = 512 * 1024;
/** Of bytes between two squares. Over more than this, another read is cheaper. */
const longestGap = 64 * 1024;
/** Cloudflare lets a request have six open at once. */
const mostReads = 6;
const mostPlaces = 500;
const idLength = 36;

type Read = {
	start: number;
	end: number;
	places: Array<{ id: string; start: number; end: number }>;
};

/** Undefined for a version from before this file, and for one that makes no sense. */
export async function openIndex(bucket: R2Bucket, folder: string) {
	const file = await bucket.get(`${folder}/links-index`);
	const bytes = await file?.arrayBuffer();
	return bytes && bytes.byteLength >= 16 && bytes.byteLength % 8 === 0
		? new DataView(bytes)
		: undefined;
}

/**
 * The links of these places by ID, from number `next` on. They must be in the order of their squares. Also
 * says where to go on, which is after the last of them when all is done.
 */
export async function readLinks(
	bucket: R2Bucket,
	folder: string,
	index: DataView,
	places: Array<Wanted>,
	next: number,
) {
	const plan = plannedReads(index, places, next);
	const found = await Promise.all(
		plan.reads.map(async ({ start, end, places: here }) => {
			try {
				const range = { offset: start, length: end - start };
				const file = await bucket.get(`${folder}/links`, { range });
				const bytes = Buffer.from((await file?.arrayBuffer()) ?? new ArrayBuffer(0));
				return here.flatMap((one) => {
					const links = findIn(bytes.subarray(one.start - start, one.end - start), one.id);
					return links ? [[one.id, links] as const] : [];
				});
			} catch {
				// The others are still worth having. Nothing is logged, because it could say where someone goes.
				return [];
			}
		}),
	);
	return { links: new Map(found.flat()), next: plan.next };
}

function plannedReads(index: DataView, places: Array<Wanted>, from: number) {
	const reads: Array<Read> = [];
	const last = Math.min(places.length, from + mostPlaces);
	let square = -1;
	let lines: { start: number; end: number } | undefined;
	for (let next = from; next < last; next += 1) {
		const place = places[next];
		if (!place) {
			break;
		}
		if (place.square !== square) {
			({ square } = place);
			lines = linesOf(index, square);
		}
		if (!lines) {
			continue;
		}
		const read = reads.at(-1);
		const { start, end } = lines;
		if (read && end - read.start <= longestRead && start - read.end <= longestGap) {
			read.end = end;
			read.places.push({ id: place.id, start, end });
		} else if (reads.length < mostReads) {
			reads.push({ start, end, places: [{ id: place.id, start, end }] });
		} else {
			return { reads, next };
		}
	}
	return { reads, next: last };
}

/** Where the lines of a square are. Undefined when nothing in it has links. */
function linesOf(index: DataView, square: number) {
	// The last one is the end.
	let [low, high] = [0, index.byteLength / 8 - 1];
	while (low < high) {
		const middle = (low + high) >> 1;
		const at = middle * 8;
		const number = index.getUint32(at, true);
		if (number === square) {
			const [start, end] = [index.getUint32(at + 4, true), index.getUint32(at + 12, true)];
			return end > start ? { start, end } : undefined;
		}
		if (number < square) {
			low = middle + 1;
		} else {
			high = middle;
		}
	}
	return undefined;
}

/** The links of a place among the lines of its square, which are in the order of their IDs. */
function findIn(lines: Buffer, id: string): Links | undefined {
	const newLine = 10;
	let [low, high] = [0, lines.length];
	while (low < high) {
		const middle = (low + high) >> 1;
		const start = middle === 0 ? 0 : lines.lastIndexOf(newLine, middle - 1) + 1;
		const nextLine = lines.indexOf(newLine, start);
		const end = nextLine === -1 ? lines.length : nextLine;
		const here = lines.toString("latin1", start, start + idLength);
		if (here === id) {
			const links: unknown = JSON.parse(lines.toString("utf8", start + idLength, end));
			return Array.isArray(links) ? links : undefined;
		}
		if (here < id) {
			low = end + 1;
		} else {
			high = start;
		}
	}
	return undefined;
}
