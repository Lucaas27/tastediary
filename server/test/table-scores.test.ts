import { env } from "cloudflare:workers";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { pair, save, shareMeals, visit } from "./meal-makers.ts";
import { person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Table = Array<{
	id: string;
	places: Array<{ overtureId: string; score: number }>;
	loved: Array<{ overtureId: string }>;
}>;

const path = "/sharing/table-scores";
const position = { latitude: 53.48, longitude: -2.24 };

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM people").run();
});

let visits = 0;
const went = (who: Person, overtureId: unknown, score: unknown, place: object = {}) =>
	save(
		who,
		`v${(visits += 1)}`,
		visit({
			score,
			place: { name: `At ${String(overtureId)}`, kind: "Bakery", overtureId, position, ...place },
		}),
	);
const ask = async (who: Person) => {
	const response = await who.call("GET", path);
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	return (await response.json<{ people: Table }>()).people;
};
const scoresOf = async (who: Person) => (await ask(who))[0]?.places ?? [];
const lovedOf = async (who: Person) =>
	((await ask(who))[0]?.loved ?? []).map(({ overtureId }) => overtureId);

it("gives each average wherever the place is, and names only the places they loved", async () => {
	const { sam, ana } = await pair();
	await went(ana, "near", 9, { address: "1 High St", exactKind: "Sweets and desserts" });
	await went(ana, "near", 8);
	await went(ana, "far", 10, { position: { latitude: 38.7, longitude: -9.1 } });
	await went(ana, "poor", 7.9, { name: "Nobody hears this" });
	expect(await ask(sam)).toEqual([
		{
			id: ana.id,
			places: [
				{ overtureId: "far", score: 10 },
				{ overtureId: "near", score: 8.5 },
				{ overtureId: "poor", score: 7.9 },
			],
			loved: [
				{
					overtureId: "far",
					name: "At far",
					kind: "Bakery",
					position: { latitude: 38.7, longitude: -9.1 },
				},
				expect.objectContaining({ overtureId: "near", name: "At near", position }),
			],
		},
	]);
	const said = JSON.stringify((await ask(sam)).map(({ places, loved }) => [places, loved]));
	for (const secret of ["visitedOn", "dishes", "people", "note", "price", "Nobody hears this"]) {
		expect(said).not.toContain(secret);
	}
	expect(await ask(ana)).toEqual([]);
});

it("is only for the table, not for people who share just scores, and stops with it", async () => {
	const { sam, ana } = await pair();
	const [tom, eve] = [await person("Tom"), await person("Eve")];
	await env.DB.batch(
		[
			[sam.id, tom.id],
			[tom.id, sam.id],
		].map((ids) =>
			env.DB.prepare("INSERT INTO sharing (person_id, other_id, names) VALUES (?, ?, '[]')").bind(
				...ids,
			),
		),
	);
	await went(ana, "tile", 9);
	await went(tom, "tile", 9);
	expect((await ask(sam)).map(({ id }) => id)).toEqual([ana.id]);
	expect(await ask(tom)).toEqual([]);
	expect(await ask(eve)).toEqual([]);
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(ana.id).run();
	expect(await ask(sam)).toEqual([]);
	await env.DB.prepare("DELETE FROM suspensions").run();
	expect(await sam.status("DELETE", `/sharing/people/${ana.id}`)).toBe(204);
	expect(await ask(sam)).toEqual([]);
});

it("ends with a block", async () => {
	const { sam, ana } = await pair();
	await went(ana, "tile", 9);
	expect(await ask(sam)).toHaveLength(1);
	await env.DB.prepare("INSERT INTO blocks (person_id, blocked_id) VALUES (?, ?)")
		.bind(ana.id, sam.id)
		.run();
	expect(await ask(sam)).toEqual([]);
});

it("leaves out hidden scores, places added by hand, deleted visits and what is no score", async () => {
	const { sam, ana } = await pair();
	await went(ana, "tile", 9);
	await went(ana, "secret", 10);
	await went(ana, undefined, 10);
	await went(ana, 7, 10);
	await went(ana, "text", "10");
	await save(ana, "gone", visit({ score: 10 }));
	await save(ana, "gone", null);
	expect(await ana.status("PUT", "/sharing/hidden", { place: "secret", hidden: true })).toBe(204);
	expect(await scoresOf(sam)).toEqual([{ overtureId: "tile", score: 9 }]);
	expect(await lovedOf(sam)).toEqual(["tile"]);
});

it("names no places of someone who turned their top three off", async () => {
	const { sam, ana } = await pair();
	await went(ana, "tile", 9);
	expect(await ana.status("PUT", "/me/top-three", { shown: false })).toBe(204);
	expect(await scoresOf(sam)).toHaveLength(1);
	expect(await lovedOf(sam)).toEqual([]);
	expect(await ana.status("PUT", "/me/top-three", { shown: true })).toBe(204);
	expect(await lovedOf(sam)).toEqual(["tile"]);
});

it("needs a key", async () => {
	expect((await request("GET", path)).status).toBe(401);
});

it("reads no more than it has to with twenty people and a thousand visits each", async () => {
	const sam = await person("Sam");
	for (let made = 0; made < 20; made += 1) {
		const other = await person(`P${made}`);
		await shareMeals(sam, other);
		await env.DB.prepare(
			`INSERT INTO diary (person_id, id, kind, body, changed_at, seq)
			WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
			SELECT ?1, 'v' || i, 'visit', json_object('place', json_object('name', 'Place ' || (i % 300),
				'kind', 'Restaurant', 'overtureId', 'p' || (i % 300), 'position',
				json_object('latitude', 53.8, 'longitude', -1.55)), 'score', 8), 1, i FROM n`,
		)
			.bind(other.id)
			.run();
	}
	const rows: Array<number> = [];
	const prepare = env.DB.prepare.bind(env.DB);
	const spy = vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
		const statement = prepare(sql);
		if (!sql.includes("diary_scores")) {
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
	expect(people.every(({ places, loved }) => places.length === 300 && loved.length === 50)).toBe(
		true,
	);
	expect(rows).toHaveLength(1);
	expect(rows[0]).toBeGreaterThan(0);
	expect(rows[0]).toBeLessThanOrEqual(60_000);
}, 60_000);
