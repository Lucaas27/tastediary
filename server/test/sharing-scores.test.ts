import { env } from "cloudflare:workers";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Scores = {
	people: Array<{ id: string; places: Array<{ overtureId: string; score: number }> }>;
};

const path = "/sharing/scores";
const town = { latitude: 53.8, longitude: -1.55 };

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM people").run();
});

let visits = 0;
const visit = (score: unknown, place: object = {}, body: object = {}) => ({
	id: `v${(visits += 1)}`,
	kind: "visit",
	changedAt: 1,
	body: {
		place: {
			name: "Tile Street",
			kind: "Restaurant",
			overtureId: "tile",
			address: "1 Tile Street",
			position: town,
			...place,
		},
		visitedOn: "2026-12-20",
		score,
		price: 42,
		dishes: ["Gyoza"],
		photos: [],
		people: ["Jo"],
		note: "Tell nobody",
		lists: [],
		...body,
	},
});
const send = async (who: Person, ...changes: Array<unknown>) =>
	expect(await who.status("POST", "/diary/changes", { changes })).toBe(204);
const ask = async (who: Person, at: object = town, km = 5) => {
	const response = await who.call("POST", path, { ...at, km });
	expect(response.status).toBe(200);
	return (await response.json<Scores>()).people;
};
const share = (one: Person, other: Person) =>
	env.DB.batch(
		[
			[one.id, other.id],
			[other.id, one.id],
		].map((pair) =>
			env.DB.prepare("INSERT INTO sharing (person_id, other_id, names) VALUES (?, ?, '[]')").bind(
				...pair,
			),
		),
	);
async function pair() {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await share(sam, ana);
	return { sam, ana };
}

it("gives each person's average for a real place, and nothing else about their visits", async () => {
	const { sam, ana } = await pair();
	await send(ana, visit(9), visit(8), visit(8.5, { overtureId: "olive", name: "Olive" }));
	const people = await ask(sam);
	expect(people).toEqual([
		{
			id: ana.id,
			places: [
				{ overtureId: "olive", score: 8.5 },
				{ overtureId: "tile", score: 8.5 },
			],
		},
	]);
	// Without the IDs, which are random and could hold any number.
	const said = JSON.stringify(people.map(({ places }) => places));
	for (const secret of ["2026-12", "42", "Gyoza", "Jo", "Tell nobody", "v1"]) {
		expect(said).not.toContain(secret);
	}
	expect(await ask(ana)).toEqual([]);
});

it("goes both ways, and only between two who agreed", async () => {
	const { sam, ana } = await pair();
	const eve = await person("Eve");
	await send(sam, visit(7));
	await send(ana, visit(9));
	expect((await ask(ana)).map(({ id }) => id)).toEqual([sam.id]);
	expect(await ask(eve)).toEqual([]);
	expect(await sam.status("DELETE", `/sharing/people/${ana.id}`)).toBe(204);
	expect(await ask(sam)).toEqual([]);
	expect(await ask(ana)).toEqual([]);
});

it("leaves out a place that was added by hand, one with a score hidden, and one far away", async () => {
	const { sam, ana } = await pair();
	await send(
		ana,
		visit(9),
		visit(9, { overtureId: "secret" }),
		visit(9, { overtureId: undefined, name: "Mum's house" }),
		visit(9, { overtureId: "far", position: { latitude: 51.5, longitude: -0.12 } }),
		{ ...visit(9, { overtureId: "want" }), kind: "want" },
	);
	expect(await ana.status("PUT", "/sharing/hidden", { place: "secret", hidden: true })).toBe(204);
	expect((await ask(sam))[0]?.places.map(({ overtureId }) => overtureId)).toEqual(["tile"]);
	expect(await ana.status("PUT", "/sharing/hidden", { place: "secret", hidden: false })).toBe(204);
	expect((await ask(sam))[0]?.places).toHaveLength(2);
});

it("doesn't count a visit that was deleted, or a score that isn't one", async () => {
	const { sam, ana } = await pair();
	const gone = visit(2);
	await send(ana, gone, visit(9), visit("10"), visit(400), visit(8, { overtureId: 7 }));
	await send(ana, { id: gone.id, kind: "visit", changedAt: 2, body: null });
	expect((await ask(sam))[0]?.places.map(({ score }) => score)).toEqual([9]);
});

it("stops when one blocks the other, and while one is suspended", async () => {
	const { sam, ana } = await pair();
	await send(ana, visit(9));
	await send(sam, visit(9));
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(ana.id).run();
	expect(await ask(sam)).toEqual([]);
	expect(await ask(ana)).toEqual([]);
	await env.DB.prepare("DELETE FROM suspensions").run();
	expect(await ask(sam)).toHaveLength(1);
	await env.DB.prepare("INSERT INTO blocks (person_id, blocked_id) VALUES (?, ?)")
		.bind(ana.id, sam.id)
		.run();
	expect(await ask(sam)).toEqual([]);
});

it("turns down a search that isn't one, and anyone signed out", async () => {
	expect((await request("POST", path, undefined, { ...town, km: 5 })).status).toBe(401);
	const { sam } = await pair();
	for (const at of [{}, { latitude: "north", longitude: 0, km: 5 }, { ...town, km: 500 }]) {
		expect(await sam.status("POST", path, at)).toBe(400);
	}
	expect(await sam.status("GET", `${path}?latitude=53.8&longitude=-1.5&km=5`)).toBe(404);
});

/** So many visits to 300 places in the town. */
const fill = (who: Person, many: number) =>
	env.DB.prepare(
		`INSERT INTO diary (person_id, id, kind, body, changed_at, seq)
		WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2)
		SELECT ?1, 'v' || i, 'visit', json_object('place', json_object('name', 'Place ' || (i % 300),
			'kind', 'Restaurant', 'overtureId', 'p' || (i % 300), 'position',
			json_object('latitude', 53.8, 'longitude', -1.55)), 'score', 8), 1, i FROM n`,
	)
		.bind(who.id, many)
		.run();

it("reads no more than it has to with twenty people and a thousand visits each", async () => {
	const sam = await person("Sam");
	const stranger = await person("Stranger");
	await fill(stranger, 3000);
	for (let made = 0; made < 20; made += 1) {
		const other = await person(`P${made}`);
		await share(sam, other);
		await fill(other, 1000);
	}
	const rows: Array<number> = [];
	const prepare = env.DB.prepare.bind(env.DB);
	const spy = vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
		const statement = prepare(sql);
		if (!sql.includes("FROM diary")) {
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
	const people = await ask(sam);
	spy.mockRestore();
	expect(people).toHaveLength(20);
	expect(people.every(({ places }) => places.length === 300)).toBe(true);
	expect(rows).toHaveLength(1);
	expect(rows[0]).toBeGreaterThan(0);
	expect(rows[0]).toBeLessThanOrEqual(25_000);
}, 60_000);

it("logs nothing when it goes wrong, because the town says where someone is", async () => {
	const { sam } = await pair();
	const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const prepare = env.DB.prepare.bind(env.DB);
	const spy = vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
		if (sql.includes("diary_scores")) {
			throw new Error("Secret town");
		}
		return prepare(sql);
	});
	expect(await sam.status("POST", path, { ...town, km: 5 })).toBe(500);
	expect(logged).not.toHaveBeenCalled();
	spy.mockRestore();
	logged.mockRestore();
});
