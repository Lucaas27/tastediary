import { env } from "cloudflare:workers";
import { expect, it, vi } from "vite-plus/test";
import { exactKindOf } from "../src/exact-kind.ts";
import { shownVisits } from "../src/public-lists.ts";
import { isWaiting } from "../src/safety.ts";
import { coverFor } from "../src/photo-checks.ts";
import { person } from "./people.ts";
import type { Person } from "./people.ts";

// The search for public lists is one large query, so that it reads few rows. These compare it with the
// same rules in plain code, over made-up lists, and count what it reads.

/** Always the same numbers for the same `seed`, so that a failure can be repeated. */
function dice(seed: number) {
	let state = seed;
	const next = () => {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
		return state / 2_147_483_648;
	};
	return {
		upTo: (most: number) => Math.floor(next() * most),
		chance: (share: number) => next() < share,
	};
}
const town = { latitude: 51.5, longitude: -0.12, km: 5 };
const kinds = [
	{ kind: "Coffee" },
	{ kind: "Bakery" },
	{ kind: "Bakery", exactKind: "Bakery" },
	{ kind: "Bakery", exactKind: "Sweets and desserts" },
	// Changed by an older version of the app.
	{ kind: "Coffee", exactKind: "Sweets and desserts" },
];

/** Puts rows in a table as they are, without the many requests that phones would send. */
async function insert(
	table: string,
	rows: Array<Record<string, string | number | null | undefined>>,
) {
	const columns = Object.keys(rows[0] ?? {});
	for (let start = 0; start < rows.length; start += 500) {
		await env.DB.prepare(
			`INSERT OR IGNORE INTO ${table} (${columns.join(", ")})
			SELECT ${columns.map((name) => `value ->> '$.${name}'`).join(", ")} FROM json_each(?)`,
		)
			.bind(JSON.stringify(rows.slice(start, start + 500)))
			.run();
	}
}

/** People, lists and visits with everything that can hide one or change its place in the order. */
async function makeUp(eve: Person, seed: number) {
	const { upTo, chance } = dice(seed);
	await env.DB.batch(
		[
			"DELETE FROM reports",
			"DELETE FROM photo_checking",
			"DELETE FROM people WHERE id LIKE 'p%-%-x'",
		].map((step) => env.DB.prepare(step)),
	);
	const isLarge = seed % 4 === 0;
	const now = Math.floor(Date.now() / 1000);
	const month = 31 * 24 * 60 * 60;
	const people = Array.from({ length: isLarge ? 75 : 14 }, (_, n) => `p${upTo(1e9)}-${n}-x`);
	const everyone = [...people, eve.id];
	const oneOf = <T>(all: Array<T>) => all[upTo(all.length)];
	await insert(
		"people",
		people.map((id) => ({ id, name: id, created_at: chance(0.1) ? now : now - month })),
	);
	const lists = people.flatMap((owner) =>
		Array.from({ length: isLarge ? 1 : upTo(6) }, () => ({
			id: `l${upTo(1e9)}`,
			owner_id: owner,
			name: "Us",
			audience: chance(isLarge ? 0.95 : 0.8) ? "public" : oneOf(["me", "people"]),
		})),
	);
	await insert("lists", lists);
	const inLists = lists.flatMap(({ id, owner_id }) => [
		{ list_id: id, person_id: owner_id, joined_at: 1, shown: null },
		...Array.from({ length: upTo(4) }, () => ({
			list_id: id,
			person_id: oneOf(everyone),
			joined_at: chance(0.8) ? 1 : null,
			shown: oneOf([0, 1, 1, null]),
		})).filter(({ person_id }) => person_id !== owner_id),
	]);
	await insert("list_people", inLists);
	const visits = inLists.flatMap(({ list_id, person_id }) =>
		Array.from({ length: upTo(6) }, () => {
			const place = upTo(isLarge ? 60 : 12);
			return {
				list_id,
				person_id,
				id: `v${upTo(1e9)}`,
				added_at: now - upTo(3) * month,
				taken_out: chance(0.1) ? 1 : 0,
				kind: chance(0.95) ? "visit" : "want",
				body: chance(0.95)
					? JSON.stringify({
							place: {
								name: chance(0.9) ? `Place ${place}` : undefined,
								overtureId: chance(0.7) ? `o${place}` : undefined,
								...oneOf(kinds),
								position: {
									latitude: town.latitude + (chance(0.9) ? 0.01 : 0.2),
									longitude: town.longitude + (chance(0.9) ? 0.01 : 0.2),
								},
							},
							photos: Array.from({ length: upTo(3) }, (__, n) => `${n}.jpg`),
						})
					: null,
			};
		}),
	);
	await insert(
		"diary",
		visits.map(({ person_id, id, kind, body }, seq) => ({
			person_id,
			id,
			kind,
			body,
			changed_at: 1,
			seq: seed * 10_000 + seq,
		})),
	);
	const entries = visits.map(({ list_id, person_id, id, added_at, taken_out }) => ({
		list_id,
		person_id,
		entry_id: id,
		added_at,
		taken_out,
	}));
	// Some are in another list too.
	await insert("list_entries", [
		...entries,
		...entries
			.filter(() => chance(0.2))
			.flatMap((entry) => {
				const other = oneOf(inLists.filter(({ person_id }) => person_id === entry.person_id));
				return [{ ...entry, list_id: other.list_id }];
			}),
	]);
	await insert(
		"photo_checks",
		visits.flatMap(({ person_id, id }) =>
			["0.jpg", "1.jpg"].flatMap((photo) =>
				chance(0.8)
					? [
							{
								person_id,
								visit_id: id,
								photo,
								state: oneOf(["clear", "clear", "old", "waiting", "flagged"]),
							},
						]
					: [],
			),
		),
	);
	if (chance(0.5)) {
		await env.DB.prepare("INSERT INTO photo_checking (only) VALUES (1)").run();
	}
	const some = (share: number) => entries.filter(() => chance(share));
	await insert(
		"list_reactions",
		some(0.4).flatMap(({ list_id, person_id, entry_id }) =>
			Array.from({ length: 1 + upTo(4) }, () => ({
				list_id,
				person_id,
				entry_id,
				author_id: oneOf(everyone),
				reaction: oneOf(["a", "b"]),
				public: chance(0.8) ? 1 : 0,
			})),
		),
	);
	await insert(
		"reports",
		some(0.15).flatMap(({ list_id, person_id, entry_id }) =>
			Array.from({ length: 1 + upTo(3) }, () => ({
				id: `r${upTo(1e9)}`,
				reporter_id: oneOf([...people.slice(0, 5), eve.id]),
				person_id,
				reason: "spam",
				list_id,
				entry_id,
				handled_at: chance(0.3) ? 1 : null,
			})),
		),
	);
	await insert("blocks", [
		{ person_id: eve.id, blocked_id: oneOf(people) },
		{ person_id: oneOf(people), blocked_id: eve.id },
	]);
	await insert("suspensions", [{ person_id: oneOf(people), for_good: 0 }]);
	return people;
}

type Seen = {
	list_id: string;
	owner_id: string;
	person_id: string;
	entry_id: string;
	month: string;
	place: string | null;
	kind: string;
	exact_kind: string | null;
	latitude: number;
	longitude: number;
	photo: string | null;
};
const less = (one: string, other: string) => (one < other ? -1 : one > other ? 1 : 0);
const groupsOf = <T>(all: Array<T>, by: (one: T) => string) => [...Map.groupBy(all, by)];
const countOf = (all: Array<string | null>) => new Set(all.filter((one) => one !== null)).size;

/** Every visit that `eve` may see, by the one rule for that. */
const seenBy = async (eve: Person) =>
	(
		await env.DB.prepare(
			`SELECT lists.id AS list_id, lists.owner_id, entry.person_id, entry.entry_id,
				strftime('%Y-%m', entry.added_at, 'unixepoch') AS month,
				coalesce(diary.body ->> '$.place.overtureId', lower(trim(diary.body ->> '$.place.name'))) AS place,
				diary.body ->> '$.place.kind' AS kind,
				diary.body ->> '$.place.exactKind' AS exact_kind,
				diary.body ->> '$.place.position.latitude' AS latitude,
				diary.body ->> '$.place.position.longitude' AS longitude,
				iif(${isWaiting("entry.person_id", "entry.entry_id")}, NULL, ${coverFor("?1")}) AS photo
			${shownVisits}`,
		)
			.bind(eve.id)
			.all<Seen>()
	).results;

const read = async <T>(sql: string) => (await env.DB.prepare(sql).all<T>()).results;
/** The reactions that count: said in public, by someone outside the list whom `eve` may hear. */
async function outsidersIn(eve: Person) {
	const apart = new Set(
		(
			await env.DB.prepare(
				`SELECT person_id AS id FROM suspensions UNION SELECT blocked_id FROM blocks WHERE person_id = ?1
				UNION SELECT person_id FROM blocks WHERE blocked_id = ?1`,
			)
				.bind(eve.id)
				.all<{ id: string }>()
		).results.map(({ id }) => id),
	);
	const inside = new Set(
		(
			await read<{ one: string }>(
				"SELECT list_id || ' ' || person_id AS one FROM list_people WHERE joined_at IS NOT NULL",
			)
		).map(({ one }) => one),
	);
	type Said = { list_id: string; person_id: string; entry_id: string; author_id: string };
	const said = await read<Said>("SELECT * FROM list_reactions WHERE public = 1");
	return said.filter(
		({ list_id, author_id }) => !apart.has(author_id) && !inside.has(`${list_id} ${author_id}`),
	);
}

/** What a search or, with `whose`, a profile should answer. */
type Asked = { kind?: string; exactKind?: string; whose?: string };
async function expected(eve: Person, { kind, exactKind, whose }: Asked) {
	const all = await seenBy(eve);
	const theirs = new Set(
		(
			await env.DB.prepare(
				`SELECT lists.id FROM lists JOIN list_people AS who ON who.list_id = lists.id
				WHERE who.person_id = ? AND joined_at IS NOT NULL AND (owner_id = person_id OR shown = 1)`,
			)
				.bind(whose ?? "")
				.all<{ id: string }>()
		).results.map(({ id }) => id),
	);
	const found = all.filter((visit) =>
		whose
			? theirs.has(visit.list_id)
			: Math.abs(visit.latitude - town.latitude) < 0.04 &&
				Math.abs(visit.longitude - town.longitude) < 0.07 &&
				(!kind || visit.kind === kind) &&
				(!exactKind ||
					(exactKindOf({ kind: visit.kind, exactKind: visit.exact_kind }) ?? visit.kind) ===
						exactKind),
	);
	const reactions = await outsidersIn(eve);
	const popular = new Set(
		groupsOf(
			found.filter(({ place }) => place !== null),
			({ place }) => String(place),
		)
			.filter(([, visits]) => countOf(visits.map(({ person_id }) => person_id)) > 1)
			.map(([place]) => place),
	);
	const lists = groupsOf(found, ({ list_id }) => list_id)
		.map(([id, visits]) => {
			const places = visits.map(({ place }) => place);
			const here = new Set(visits.map((visit) => `${visit.person_id} ${visit.entry_id}`));
			const outside = reactions.filter(
				(one) => one.list_id === id && here.has(`${one.person_id} ${one.entry_id}`),
			);
			return {
				id,
				ownerId: visits[0]?.owner_id ?? "",
				worth: whose
					? 0
					: countOf(places.filter((place) => place !== null && popular.has(place))) +
						countOf(outside.map(({ author_id }) => author_id)),
				places: countOf(places),
				latest:
					visits
						.map(({ month }) => month)
						.toSorted(less)
						.at(-1) ?? "",
				photos: visits
					.filter(({ photo }) => photo !== null)
					.toSorted(
						(one, other) =>
							Number(one.person_id !== whose) * Number(!!whose) -
								Number(other.person_id !== whose) * Number(!!whose) ||
							less(other.month, one.month) ||
							less(one.entry_id, other.entry_id),
					)
					.slice(0, 4)
					.map(({ person_id, entry_id, photo }) => ({ personId: person_id, id: entry_id, photo })),
			};
		})
		.toSorted(
			(one, other) =>
				other.worth - one.worth ||
				other.places - one.places ||
				less(other.latest, one.latest) ||
				less(one.id, other.id),
		)
		.filter(
			(list, index, ranked) =>
				whose ||
				ranked.slice(0, index).filter(({ ownerId }) => ownerId === list.ownerId).length < 3,
		);
	return {
		lists: lists
			.slice(0, 50)
			.map(({ id, ownerId, places, photos }) => ({ id, ownerId, places, photos })),
		more: lists.length > 50,
	};
}

type Answer = {
	lists: Array<{ id: string; ownerId: string; places: number; photos: Array<object> }>;
	more: boolean;
};
const answerOf = async (response: Response) => {
	const { lists, more } = await response.json<Answer>();
	return {
		lists: lists.map(({ id, ownerId, places, photos }) => ({ id, ownerId, places, photos })),
		more,
	};
};

it("finds the same lists, in the same order and with the same photos, as the rules in plain code", async () => {
	const eve = await person("Eve");
	const seen = { lists: 0, photos: 0, full: 0 };
	for (let seed = 1; seed <= 12; seed += 1) {
		const people = await makeUp(eve, seed);
		for (const asked of [
			{},
			{ kind: "Bakery" },
			{ kind: "Bakery", exactKind: "Bakery" },
			{ kind: "Bakery", exactKind: "Sweets and desserts" },
		]) {
			const answer = await answerOf(
				await eve.call("POST", "/public/lists/search", { ...town, ...asked }),
			);
			expect({ seed, asked, ...answer }).toEqual({ seed, asked, ...(await expected(eve, asked)) });
			seen.lists += answer.lists.length;
			seen.photos += answer.lists.filter(({ photos }) => photos.length > 0).length;
			seen.full += answer.more ? 1 : 0;
		}
		for (const whose of people.slice(0, 3)) {
			const response = await eve.call("GET", `/public/people/${whose}`);
			if (response.status === 200) {
				expect({ seed, ...(await answerOf(response)) }).toEqual({
					seed,
					...(await expected(eve, { whose })),
				});
			}
		}
	}
	// The made-up lists must reach what this is about.
	expect(seen.lists).toBeGreaterThan(100);
	expect(seen.photos).toBeGreaterThan(50);
	expect(seen.full).toBeGreaterThan(0);
});

/** Rows that D1 counts as read for the one large query of each request. */
async function readBy(who: Person, method: string, path: string, body?: unknown) {
	const rows: Array<number> = [];
	const prepare = env.DB.prepare.bind(env.DB);
	const spy = vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
		const statement = prepare(sql);
		if (!sql.includes("diary")) {
			return statement;
		}
		const bind = statement.bind.bind(statement);
		statement.bind = (...values) => {
			const bound = bind(...values);
			const all = bound.all.bind(bound);
			bound.all = async <T>() => {
				const answer = await all<T>();
				rows.push(answer.meta.rows_read);
				return answer;
			};
			return bound;
		};
		return statement;
	});
	expect(await who.status(method, path, body)).toBe(200);
	spy.mockRestore();
	expect(rows).toHaveLength(1);
	return rows[0] ?? 0;
}

it("reads rows in step with the visits it finds, not with the lists times the visits", async () => {
	const eve = await person("Eve");
	const each = 20;
	const area = { latitude: 53.4, longitude: -2.2, km: 5 };
	/** People with a public list each, and 20 visits in it. */
	const add = async (from: number, to: number) => {
		const ids = Array.from({ length: to - from }, (_, n) => `c${from + n}`);
		const visits = ids.flatMap((person_id, who) =>
			Array.from({ length: each }, (_, n) => ({
				person_id,
				entry_id: `${person_id}-${n}`,
				list_id: person_id,
				place: `c${(who * 7 + n) % 150}`,
				seq: n,
			})),
		);
		await insert(
			"people",
			ids.map((id) => ({ id, name: id, created_at: 1 })),
		);
		await insert(
			"lists",
			ids.map((id) => ({ id, owner_id: id, name: "Us", audience: "public" })),
		);
		await insert(
			"list_people",
			ids.map((id) => ({ list_id: id, person_id: id, joined_at: 1 })),
		);
		await insert(
			"diary",
			visits.map(({ person_id, entry_id, place, seq }) => ({
				person_id,
				id: entry_id,
				kind: "visit",
				body: JSON.stringify({
					place: { name: place, kind: "Coffee", overtureId: place, position: area },
					score: 8,
					photos: ["a.jpg"],
				}),
				changed_at: 1,
				seq,
			})),
		);
		await insert(
			"list_entries",
			visits.map(({ list_id, person_id, entry_id }) => ({ list_id, person_id, entry_id })),
		);
		await insert(
			"list_reactions",
			visits
				.filter(({ seq }) => seq < 2)
				.map(({ list_id, person_id, entry_id }) => ({
					list_id,
					person_id,
					entry_id,
					author_id: eve.id,
					reaction: "a",
					public: 1,
				})),
		);
	};
	const search = () => readBy(eve, "POST", "/public/lists/search", area);
	await add(0, 75);
	const some = await search();
	await add(75, 150);
	const twice = await search();
	expect(some).toBeGreaterThan(75 * each);
	expect(twice).toBeLessThan(some * 2.1);
	// It was about 21 for each visit when this was written, and 180 before.
	expect(twice / (150 * each)).toBeLessThan(30);
	const exact = { ...area, kind: "Coffee", exactKind: "Coffee" };
	expect(await readBy(eve, "POST", "/public/lists/search", exact)).toBe(twice);
	const scores = await readBy(eve, "POST", "/public/places/scores", area);
	expect(twice).toBeLessThan(scores * 2);
});
