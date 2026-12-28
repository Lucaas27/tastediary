import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { run } from "../safety/commands.ts";
import type { Step } from "../safety/commands.ts";
import { holdByItself } from "../src/hold.ts";
import { pair, save, shareMeals, visit } from "./meal-makers.ts";
import { flags, look, person } from "./people.ts";
import type { Person } from "./people.ts";

type Part = {
	personId: string;
	id: string;
	body: { score: number; note?: string; photos: Array<string>; dishRatings: Array<object> };
};
type Meal = {
	personId?: string;
	id: string;
	guests: Array<{ id: string; name: string | null }>;
	others: number;
	parts: Array<Part>;
	canJoin?: boolean;
};

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM reports").run();
	await env.DB.prepare("DELETE FROM people").run();
});
afterEach(() => {
	vi.restoreAllMocks();
});

const filed = async () =>
	(
		await env.DB.prepare(
			"SELECT visit_id, meal_id FROM meal_parts WHERE taken_out = 0 ORDER BY visit_id",
		).all<{ visit_id: string; meal_id: string }>()
	).results.map(({ visit_id, meal_id }) => `${visit_id} in ${meal_id}`);
const answer = async (who: Person, path: string) =>
	(await who.call("GET", path)).json<{ meals: Array<Meal>; more: boolean }>();
const meals = async (who: Person) => (await answer(who, "/meals")).meals;
const mine = async (who: Person) => (await answer(who, "/meals/mine")).meals;
/** The score of each part that someone gets, of the meals others logged and of their own. */
const scores = async (who: Person) =>
	[...(await meals(who)), ...(await mine(who))]
		.flatMap(({ parts }) => parts.map(({ body }) => body.score))
		.toSorted((a, b) => a - b);
const picture = new Uint8Array([0xff, 0xd8, 0xff, 1, 0xff, 0xd9]);
const otherPicture = new Uint8Array([0xff, 0xd8, 0xff, 2, 0xff, 0xd9]);

/** Sam's dinner with Ana and Tom, who don't share with each other, and what each needs to join it. */
async function dinner() {
	const { sam, ana, tag } = await pair();
	const tom = await person("Tom Hill");
	const agreement = await shareMeals(sam, tom);
	const tomsTag = { id: tom.id, name: "Tom", agreement };
	const body = visit({ people: ["Ana", "Tom", "Grandma"], sharedWith: [tag, tomsTag] });
	await save(sam, "v1", body);
	const joins = { person: sam.id, visit: "v1", agreement: tag.agreement };
	const tomJoins = { ...joins, agreement };
	const hers = visit({ people: ["Sam"], score: 7, joins });
	return { sam, ana, tom, tag, tomsTag, body, joins, tomJoins, hers };
}

it("files a visit that joins a meal its author was tagged in, until it doesn't", async () => {
	const { ana, hers } = await dinner();
	await save(ana, "a1", hers);
	expect(await filed()).toEqual(["a1 in v1"]);
	await save(ana, "a1", { ...hers, score: 5 });
	expect(await filed()).toEqual(["a1 in v1"]);
	await save(ana, "a1", { ...hers, joins: undefined });
	expect(await filed()).toEqual([]);
	await save(ana, "a1", hers);
	await save(ana, "a1", null);
	expect(await filed()).toEqual([]);
});

it("joins nothing by an old key, a meal without them, or one of their own", async () => {
	const { sam, ana, joins, hers } = await dinner();
	await save(sam, "v2", visit());
	await save(ana, "own", visit());
	for (const [index, odd] of [
		{ ...joins, agreement: "old" },
		{ ...joins, visit: "v2" },
		{ ...joins, visit: "none" },
		{ ...joins, person: ana.id, visit: "own" },
		{ person: sam.id, visit: "v1" },
		"v1",
		7,
		null,
		[joins],
		{},
	].entries()) {
		await save(ana, `a${index}`, { ...hers, joins: odd });
	}
	const eve = await person("Eve");
	await save(eve, "e1", { ...hers });
	expect(await filed()).toEqual([]);
});

it("lets the first of two that join each other win, and makes no chains", async () => {
	const { sam, ana, tom, tag, body, joins, tomJoins, hers } = await dinner();
	const back = { id: sam.id, name: "Sam", agreement: tag.agreement };
	await save(ana, "a1", { ...hers, sharedWith: [back] });
	await save(sam, "v1", { ...body, joins: { ...joins, person: ana.id, visit: "a1" } });
	expect(await filed()).toEqual(["a1 in v1"]);
	// Sam has a visit of Tom's too, and his own already has a part.
	const tomsTag = { id: sam.id, name: "Sam", agreement: tomJoins.agreement };
	await save(tom, "t1", visit({ people: ["Sam"], sharedWith: [tomsTag] }));
	await save(sam, "v1", { ...body, joins: { ...tomJoins, person: tom.id, visit: "t1" } });
	expect(await filed()).toEqual(["a1 in v1"]);
	await save(tom, "t1", visit({ people: ["Sam"], sharedWith: [tomsTag], joins: tomJoins }));
	expect(await filed()).toEqual(["a1 in v1", "t1 in v1"]);
});

it("ends when they stop sharing, and an old key doesn't bring it back", async () => {
	const { sam, ana, tag, body, hers } = await dinner();
	await save(ana, "a1", hers);
	expect(await ana.status("DELETE", `/sharing/people/${sam.id}`)).toBe(204);
	expect(await filed()).toEqual([]);
	const agreement = await shareMeals(sam, ana);
	await save(sam, "v1", { ...body, sharedWith: [{ ...tag, agreement }] });
	await save(ana, "a1", { ...hers, score: 6 });
	expect(await meals(ana)).toHaveLength(1);
	expect(await scores(sam)).toEqual([]);
});

it("gives what someone added to everyone at the meal, and nobody else", async () => {
	const { sam, ana, tom, hers } = await dinner();
	await save(ana, "a1", {
		...hers,
		note: "Too salty",
		price: 1,
		dishRatings: [{ dish: "Miso ramen", rating: "not-again" }],
		lists: ["secret-list"],
	});
	const part = {
		personId: ana.id,
		id: "a1",
		body: { score: 7, dishRatings: [{ dish: "Miso ramen", rating: "not-again" }] },
	};
	expect(await mine(sam)).toMatchObject([
		{ id: "v1", guests: [{ name: "Ana" }, { name: "Tom Hill" }], others: 1, parts: [part] },
	]);
	expect(await meals(tom)).toMatchObject([{ personId: sam.id, id: "v1", parts: [part] }]);
	for (const text of [await mine(sam), await meals(tom)].map((all) => JSON.stringify(all))) {
		for (const secret of ["salty", "2450", "secret-list", "agreement", "joins", "Grandma"]) {
			expect(text).not.toContain(secret);
		}
	}
	// Ana has it in her own diary.
	expect(await meals(ana)).toMatchObject([{ id: "v1", parts: [] }]);
	const eve = await person("Eve");
	expect([await meals(eve), await mine(eve), await mine(ana)]).toEqual([[], [], []]);
	await save(ana, "a1", { ...hers, note: "Go early", noteShared: true });
	expect((await meals(tom))[0]?.parts[0]?.body.note).toBe("Go early");
});

it("passes on the exact kind of the place in what someone added", async () => {
	const { sam, ana, tom, hers } = await dinner();
	const place = { name: "Sample Sweets", kind: "Bakery", exactKind: "Sweets and desserts" };
	await save(ana, "a1", { ...hers, place });
	for (const [meal] of [await mine(sam), await meals(tom)]) {
		expect(meal?.parts).toMatchObject([{ id: "a1", body: { place } }]);
	}
	await save(ana, "a1", { ...hers, place: { ...place, exactKind: 7 } });
	for (const [meal] of [await mine(sam), await meals(tom)]) {
		expect(meal?.parts[0]?.body).toHaveProperty("place.kind", "Bakery");
		expect(meal?.parts[0]?.body).not.toHaveProperty("place.exactKind");
	}
});

it("hides a part between two guests when one blocked the other, or reported it", async () => {
	const { sam, ana, tom, hers, tomJoins } = await dinner();
	await save(ana, "a1", hers);
	await save(tom, "t1", visit({ score: 3, joins: tomJoins }));
	expect([await scores(sam), await scores(ana), await scores(tom)]).toEqual([[3, 7], [3], [7]]);
	const report = { reason: "unkind", personId: ana.id, entryId: "a1" };
	expect(await tom.status("PUT", "/reports/r1", report)).toBe(204);
	expect([await scores(sam), await scores(tom)]).toEqual([[3, 7], []]);
	expect(await ana.status("PUT", `/blocks/${tom.id}`)).toBe(204);
	expect([await scores(sam), await scores(ana)]).toEqual([[3, 7], []]);
});

it("goes from everyone when its author wasn't there, was suspended, or the meal is gone", async () => {
	for (const end of ["not-there", "suspended", "deleted", "untagged"] as const) {
		const { sam, ana, tom, tomsTag, body, hers } = await dinner();
		await save(ana, "a1", hers);
		expect([await scores(sam), await scores(tom)]).toEqual([[7], [7]]);
		if (end === "not-there") {
			expect(await ana.status("PUT", `/meals/${sam.id}/v1/not-there`)).toBe(204);
		} else if (end === "suspended") {
			await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(ana.id).run();
		} else if (end === "deleted") {
			await save(sam, "v1", null);
		} else {
			await save(sam, "v1", { ...body, sharedWith: [tomsTag] });
		}
		expect([await scores(sam), await scores(tom)]).toEqual([[], []]);
		const left = "SELECT count(*) AS n FROM diary WHERE id = 'a1' AND body IS NOT NULL";
		expect(await env.DB.prepare(left).first("n")).toBe(1);
		await env.DB.prepare("DELETE FROM people").run();
	}
});

it("takes someone who wasn't there off what others added to the meal too", async () => {
	const { sam, ana, tom, hers } = await dinner();
	const agreement = await shareMeals(ana, tom);
	const tag = { id: tom.id, name: "Tom", agreement };
	await save(ana, "a1", { ...hers, people: ["Sam", "Tom"], sharedWith: [tag] });
	await save(ana, "a2", visit({ people: ["Tom"], sharedWith: [tag] }));
	expect((await meals(tom)).map(({ id }) => id).toSorted()).toEqual(["a1", "a2", "v1"]);
	expect(await tom.status("PUT", `/meals/${sam.id}/v1/not-there`)).toBe(204);
	// The other meal with Ana is another day out.
	expect((await meals(tom)).map(({ id }) => id)).toEqual(["a2"]);
	const kept = "SELECT not_there FROM meal_people WHERE visit_id = 'a1' AND other_id = ?";
	expect(await env.DB.prepare(kept).bind(tom.id).first("not_there")).toBe(1);
});

it.each(["deleted", "untagged", "not-there"])(
	"lets others join a visit again once the meal it was part of is %s",
	async (end) => {
		const { sam, ana, tag, tomsTag, body, hers } = await dinner();
		const back = { id: sam.id, name: "Sam", agreement: tag.agreement };
		await save(ana, "a1", { ...hers, sharedWith: [back] });
		expect((await meals(sam))[0]?.canJoin).toBe(false);
		if (end === "deleted") {
			await save(sam, "v1", null);
		}
		if (end === "untagged") {
			await save(sam, "v1", { ...body, sharedWith: [tomsTag] });
		}
		if (end === "not-there") {
			await ana.status("PUT", `/meals/${sam.id}/v1/not-there`);
		}
		expect((await meals(sam))[0]?.canJoin).toBe(true);
		const joins = { person: ana.id, visit: "a1", agreement: tag.agreement };
		await save(sam, "v2", visit({ score: 4, joins }));
		expect(await scores(ana)).toEqual([4]);
	},
);

it("says that a visit can't be joined, to someone who can't see the meal it is part of", async () => {
	const { ana, hers } = await dinner();
	const eve = await person("Eve");
	const agreement = await shareMeals(ana, eve);
	const tag = { id: eve.id, name: "Eve", agreement };
	await save(ana, "a1", { ...hers, people: ["Sam", "Eve"], sharedWith: [tag] });
	const [meal] = await meals(eve);
	expect(meal).toMatchObject({ id: "a1", canJoin: false });
	expect(JSON.stringify(meal)).not.toContain("v1");
	await save(eve, "e1", visit({ joins: { person: ana.id, visit: "a1", agreement } }));
	expect(await filed()).toEqual(["a1 in v1"]);
});

it("holds a report without reading everyone's meals", async () => {
	for (const sql of holdByItself) {
		const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`)
			.bind("r1")
			.all<{ detail: string }>();
		const scans = results.filter(({ detail }) => /^SCAN (meal_|part\b|there\b)/.test(detail));
		expect(scans).toEqual([]);
	}
});

it("gives one part for each person, the first that was joined", async () => {
	const { sam, ana, hers } = await dinner();
	await save(ana, "b2", { ...hers, score: 7 });
	await env.DB.prepare("UPDATE meal_parts SET added_at = added_at - 60").run();
	await save(ana, "a1", { ...hers, score: 2 });
	expect(await scores(sam)).toEqual([7]);
});

it("opens a photo of a part only for those at the meal, once it is checked", async () => {
	const { sam, ana, tom, hers } = await dinner();
	const body = { ...hers, photos: ["a.jpg", "b.jpg"] };
	const path = (photo: string) => `/meals/${ana.id}/a1/photos/${photo}`;
	await save(ana, "a1", { ...body, joins: undefined });
	await env.DB.prepare("INSERT INTO photo_checking (only) VALUES (1)").run();
	expect(await ana.status("PUT", "/diary/visits/a1/photos/a.jpg", picture)).toBe(204);
	await save(ana, "a1", body);
	const waits = await env.DB.prepare("SELECT photo FROM photo_checks WHERE visit_id = 'a1'").all();
	expect(waits.results).toHaveLength(1);
	look.mockResolvedValueOnce(flags);
	expect(await ana.status("PUT", "/diary/visits/a1/photos/b.jpg", otherPicture)).toBe(204);
	const states = await env.DB.prepare(
		"SELECT photo, state FROM photo_checks WHERE visit_id = 'a1' ORDER BY photo",
	).all();
	await env.DB.prepare("DELETE FROM photo_checking").run();
	expect(states.results).toMatchObject([{ state: "clear" }, { state: "flagged" }]);
	for (const who of [sam, tom]) {
		expect(await who.status("GET", path("a.jpg"))).toBe(200);
		expect(await who.status("GET", path("b.jpg"))).toBe(404);
	}
	expect((await meals(tom))[0]?.parts[0]?.body.photos).toEqual(["a.jpg"]);
	expect(await (await person("Eve")).status("GET", path("a.jpg"))).toBe(404);
	expect(await tom.status("PUT", `/blocks/${ana.id}`)).toBe(204);
	expect(await tom.status("GET", path("a.jpg"))).toBe(404);
});

it("checks a photo that is added to a part later", async () => {
	const { ana, hers } = await dinner();
	await save(ana, "a1", { ...hers, photos: ["late.jpg"] });
	await env.DB.prepare("INSERT INTO photo_checking (only) VALUES (1)").run();
	look.mockResolvedValueOnce(flags);
	expect(await ana.status("PUT", "/diary/visits/a1/photos/late.jpg", picture)).toBe(204);
	const { results } = await env.DB.prepare("SELECT photo, state FROM photo_checks").all();
	await env.DB.prepare("DELETE FROM photo_checking").run();
	expect(results).toEqual([{ photo: "late.jpg", state: "flagged" }]);
});

/** Runs one of the owner's commands on the tests' own database, and gives what it printed. */
async function type(words: string) {
	const printed: Array<string> = [];
	await run(words.split(" "), {
		query: async (_, steps: Array<Step>) =>
			(
				await env.DB.batch<Record<string, string | number | null>>(
					steps.map(({ sql, params = [] }) => env.DB.prepare(sql).bind(...params)),
				)
			).map((one) => one.results),
		ask: async () => "yes",
		print: (line) => printed.push(line),
	});
	return printed.join("\n");
}

it("keeps and holds what others saw of a reported part, and takes it out for good", async () => {
	const { sam, ana, tom, hers } = await dinner();
	const body = { ...hers, note: "Unkind words", noteShared: true };
	await save(ana, "a1", body);
	await env.DB.prepare("UPDATE diary SET changed_at = unixepoch() * 1000").run();
	const id = crypto.randomUUID();
	const report = { reason: "child_in_danger", personId: ana.id, entryId: "a1" };
	expect(await tom.status("PUT", `/reports/${id}`, report)).toBe(204);
	const stored = await env.DB.prepare("SELECT words, kept FROM reports WHERE id = ?")
		.bind(id)
		.first<{ words: string; kept: string }>();
	expect(stored?.words).toBe("Unkind words");
	expect(JSON.parse(stored?.kept ?? "{}")).toMatchObject({ visit: { dishes: ["Miso ramen"] } });
	await type(`live hold ${id}`);
	const held = await env.DB.prepare(
		`SELECT value FROM held_things, json_each(body, '$.people')
			WHERE report_id = ? AND what = 'meal' ORDER BY value`,
	)
		.bind(id)
		.all<{ value: string }>();
	expect(held.results.map(({ value }) => value)).toEqual([sam.id, tom.id].toSorted());

	expect(await scores(sam)).toEqual([7]);
	expect(await type(`live take-out ${id}`)).toContain("Takes this of Ana’s");
	expect(await scores(sam)).toEqual([]);
	await env.DB.prepare("UPDATE diary SET changed_at = 1 WHERE id = 'a1'").run();
	await save(ana, "a1", { ...body, joins: undefined });
	await save(ana, "a1", body);
	expect(await scores(sam)).toEqual([]);
});

it("says that someone added to a meal, when their visit joins one", async () => {
	const sent: Array<string> = [];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (address, init) => {
		const { aps } = await new Request(address, init).json<{ aps: { alert: { body: string } } }>();
		sent.push(aps.alert.body);
		return new Response(null, { status: 200 });
	});
	const { sam, ana, tag, hers } = await dinner();
	const token = (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", "");
	expect(await sam.status("PUT", "/me/device", { token, meals: true })).toBe(204);
	const sharedWith = [{ id: sam.id, name: "Sam", agreement: tag.agreement }];
	const visitedOn = new Date().toISOString().slice(0, 10);
	await save(ana, "a1", { ...hers, visitedOn, sharedWith });
	expect(sent).toEqual(["Ana added to a visit with you"]);
});

it("gives a meal of 20 people, each with photos and dishes, without reading too much", async () => {
	const { sam, ana, tag, joins: anas, hers } = await dinner();
	const guests = [{ who: ana, tag }];
	for (let index = 1; index < 19; index += 1) {
		const name = `Guest ${index}`;
		const who = await person(name);
		guests.push({ who, tag: { id: who.id, name, agreement: await shareMeals(sam, who) } });
	}
	const tags = guests.map((one) => one.tag);
	await save(sam, "v1", visit({ people: tags.map(({ name }) => name), sharedWith: tags }));
	const photos = ["1", "2", "3", "4", "5", "6"].map((name) => `${name}.jpg`);
	const dishes = Array.from({ length: 10 }, (_, index) => `Dish ${index}`);
	for (const [index, { who, tag: one }] of guests.entries()) {
		const joins = { ...anas, agreement: one.agreement };
		await save(who, `a${index}`, { ...hers, photos, dishes, joins });
	}
	let read = 0;
	const prepare = env.DB.prepare.bind(env.DB);
	vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
		const made = prepare(sql);
		const bind = made.bind.bind(made);
		made.bind = (...values) => {
			const bound = bind(...values);
			const all = bound.all.bind(bound);
			bound.all = async <T>() => {
				const found = await all<T>();
				read += found.meta.rows_read;
				return found;
			};
			return bound;
		};
		return made;
	});
	expect((await meals(ana))[0]?.parts).toHaveLength(18);
	expect((await mine(sam))[0]?.parts).toHaveLength(19);
	expect(read).toBeGreaterThan(0);
	expect(read).toBeLessThan(25_000);
});

it("gives your own meals 100 at a time", async () => {
	const { sam } = await dinner();
	await env.DB.batch(
		[
			`INSERT INTO diary (person_id, id, kind, body, changed_at, seq)
				SELECT ?1, 'w' || printf('%03d', i), 'visit', body, i, i + 100 FROM diary, n WHERE id = 'v1'`,
			`INSERT INTO meal_people (person_id, visit_id, other_id)
				SELECT ?1, 'w' || printf('%03d', i), other_id FROM meal_people, n WHERE visit_id = 'v1'`,
		].map((sql) =>
			env.DB.prepare(
				`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 120) ${sql}`,
			).bind(sam.id),
		),
	);
	const first = await answer(sam, "/meals/mine");
	expect([first.meals.length, first.more]).toEqual([100, true]);
	const next = await answer(sam, `/meals/mine?after=${first.meals.at(-1)?.id}`);
	expect([next.meals.length, next.more]).toEqual([21, false]);
});
