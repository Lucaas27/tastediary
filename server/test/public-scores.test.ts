import { env } from "cloudflare:workers";
import { expect, it, vi } from "vite-plus/test";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Scored = {
	places: Array<{
		overtureId: string;
		name: string;
		kind: string;
		address?: string;
		position: { latitude: number; longitude: number };
		score: number;
		people: number;
	}>;
	more: boolean;
};

const path = "/public/places/scores";
// Each test has a town of its own, because they share one database.
let towns = 0;
const newTown = () => ({ latitude: 50 + (towns += 1) / 2, longitude: -2 });
type Town = ReturnType<typeof newTown>;

let visits = 0;
const visit = (
	lists: Array<string>,
	position: Town,
	score: unknown,
	place: object = {},
	id = `v${(visits += 1)}`,
) => ({
	id,
	kind: "visit",
	changedAt: 1,
	body: {
		place: {
			name: "Tile Street",
			kind: "Restaurant",
			overtureId: "tile",
			address: "1 Tile Street",
			position,
			...place,
		},
		visitedOn: "2026-12-20",
		score,
		dishes: ["Gyoza"],
		photos: [],
		people: ["Jo"],
		note: "Tell nobody",
		lists,
	},
});
const send = async (who: Person, ...changes: Array<unknown>) =>
	expect(await who.status("POST", "/diary/changes", { changes })).toBe(204);
const ask = async (who: Person, town: Town, km = 5) => {
	const response = await who.call("POST", path, { ...town, km });
	expect(response.status).toBe(200);
	return response.json<Scored>();
};
const nothing = { places: [], more: false };

/** Someone with a public list of their own, who scored one place in it. */
async function scorer(town: Town, score: unknown, place: object = {}) {
	const who = await person("Secret Name");
	const list = await who.make("Secret List", "public");
	const added = visit([list], town, score, place);
	await send(who, added);
	return { ...who, list, visitId: added.id };
}

it("gives the average of a place that three others scored, and nothing about who they are", async () => {
	const [eve, town] = [await person("Eve"), newTown()];
	const alex = await scorer(town, 9);
	const sam = await scorer(town, 8.4);
	expect(await ask(eve, town)).toEqual(nothing);
	const kim = await scorer(town, 7);
	const response = await eve.call("POST", path, { ...town, km: 5 });
	const text = await response.text();
	expect(JSON.parse(text)).toEqual({
		places: [
			{
				overtureId: "tile",
				name: "Tile Street",
				kind: "Restaurant",
				address: "1 Tile Street",
				position: town,
				score: 8.1,
				people: 3,
			},
		],
		more: false,
	});
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	for (const secret of [alex.id, sam.id, kim.id, "Secret", "Gyoza", "2026", "Jo", "nobody"]) {
		expect([secret, text.includes(secret)]).toEqual([secret, false]);
	}
	expect(await ask(eve, { ...town, latitude: town.latitude + 0.2 })).toEqual(nothing);
});

it("counts each person once, however many visits and lists they have", async () => {
	const [eve, town] = [await person("Eve"), newTown()];
	const alex = await scorer(town, 10);
	const again = await alex.make("Again", "public");
	// Three visits, one of them in two lists. Alex's own average is 6.
	await send(alex, visit([alex.list, again], town, 4), visit([again], town, 4));
	await scorer(town, 9);
	expect(await ask(eve, town)).toEqual(nothing);
	await scorer(town, 9);
	expect((await ask(eve, town)).places).toMatchObject([{ score: 8, people: 3 }]);
});

it("never counts whoever asks", async () => {
	const [eve, town] = [await person("Eve"), newTown()];
	const alex = await scorer(town, 1);
	await scorer(town, 9);
	await scorer(town, 9);
	expect((await ask(eve, town)).places).toMatchObject([{ score: 6.3, people: 3 }]);
	expect(await ask(alex, town)).toEqual(nothing);
	await scorer(town, 9);
	expect((await ask(alex, town)).places).toMatchObject([{ score: 9, people: 3 }]);
});

const suspend = (who: Person) =>
	env.DB.prepare("INSERT INTO suspensions (person_id, for_good) VALUES (?, 0)").bind(who.id).run();

it("leaves out those who blocked each other, those we suspended, and visits someone reported", async () => {
	const town = newTown();
	const [eve, fay] = [await person("Eve"), await person("Fay")];
	const alex = await scorer(town, 5);
	const sam = await scorer(town, 8);
	const kim = await scorer(town, 8);
	await scorer(town, 8);
	expect((await ask(eve, town)).places).toMatchObject([{ score: 7.3, people: 4 }]);
	expect(await eve.status("PUT", `/blocks/${alex.id}`)).toBe(204);
	expect((await ask(eve, town)).places).toMatchObject([{ score: 8, people: 3 }]);
	expect(await sam.status("PUT", `/blocks/${eve.id}`)).toBe(204);
	expect(await ask(eve, town)).toEqual(nothing);
	// Nobody else is affected.
	expect((await ask(fay, town)).places).toMatchObject([{ people: 4 }]);
	const about = { personId: kim.id, listId: kim.list, entryId: kim.visitId, reason: "spam" };
	const reported = await fay.call("PUT", `/reports/${crypto.randomUUID()}`, about);
	expect([reported.status, await reported.text()]).toEqual([204, ""]);
	expect((await ask(fay, town)).places).toMatchObject([{ score: 7, people: 3 }]);
	await suspend(alex);
	expect(await ask(fay, town)).toEqual(nothing);
	expect((await ask(await person("New"), town)).places).toMatchObject([{ score: 8, people: 3 }]);
	// Someone suspended may still look, but everyone is apart from them.
	await suspend(fay);
	expect(await ask(fay, town)).toEqual(nothing);
});

it("counts someone in another's public list only once they agree to be shown", async () => {
	const [eve, sam, town] = [await person("Eve"), await person("Sam"), newTown()];
	const alex = await scorer(town, 9);
	await scorer(town, 9);
	await join(sam, await alex.link(alex.list));
	await send(sam, visit([alex.list], town, 3));
	expect(await ask(eve, town)).toEqual(nothing);
	const answer = async (shown: boolean) =>
		expect(await sam.status("PUT", `/lists/${alex.list}/shown`, { shown })).toBe(204);
	await answer(true);
	expect((await ask(eve, town)).places).toMatchObject([{ score: 7, people: 3 }]);
	await answer(false);
	expect(await ask(eve, town)).toEqual(nothing);
});

it("leaves out private lists, visits in none, and those taken out or deleted", async () => {
	const [eve, town] = [await person("Eve"), newTown()];
	const alex = await scorer(town, 9);
	await scorer(town, 9);
	const kim = await scorer(town, 9);
	// Kim's other visits there aren't public, so they don't change Kim's average.
	const quiet = await kim.make("Quiet", "people");
	await send(kim, visit([quiet], town, 1), visit([], town, 1));
	const expectShown = async (isShown: boolean) =>
		expect(await ask(eve, town)).toMatchObject(
			isShown ? { places: [{ score: 9, people: 3 }] } : nothing,
		);
	await expectShown(true);
	for (const [audience, isShown] of [
		["people", false],
		["me", false],
		["public", true],
	] as const) {
		expect(await kim.status("PUT", `/lists/${kim.list}`, { name: "Us", audience })).toBe(204);
		await expectShown(isShown);
	}
	const takenOut = (is: number) =>
		env.DB.prepare("UPDATE list_entries SET taken_out = ? WHERE list_id = ?")
			.bind(is, kim.list)
			.run();
	await takenOut(1);
	await expectShown(false);
	await takenOut(0);
	await expectShown(true);
	await send(alex, { id: alex.visitId, kind: "visit", changedAt: 2, body: null });
	await expectShown(false);
});

it("counts only scores from 1 to 10, at a real place with a sane position", async () => {
	const [eve, town] = [await person("Eve"), newTown()];
	await scorer(town, 1);
	await scorer(town, 10);
	const bad = await person("Bad");
	const list = await bad.make("Bad", "public");
	for (const score of [0, 0.99, 10.1, 1e300, -5, "9", null, undefined, true, [9], { a: 9 }]) {
		await send(bad, visit([list], town, score));
	}
	for (const place of [
		{ overtureId: undefined },
		{ overtureId: "" },
		{ overtureId: 7 },
		{ overtureId: "x".repeat(101) },
		{ position: undefined },
		{ position: "here" },
		{ position: { latitude: String(town.latitude), longitude: "-2" } },
		{ position: { latitude: town.latitude } },
		{ position: { latitude: town.latitude, longitude: 400 } },
	]) {
		await send(bad, visit([list], town, 9, place));
	}
	expect(await ask(eve, town)).toEqual(nothing);
	await send(bad, visit([list], town, 10));
	expect((await ask(eve, town)).places).toMatchObject([{ score: 7, people: 3 }]);
	// Without an ID, or with one that makes no sense, no number of people is enough.
	const other = newTown();
	for (const overtureId of [undefined, "", 7, "x".repeat(101)]) {
		for (const _ of [1, 2, 3]) {
			await scorer(other, 9, { overtureId });
		}
	}
	expect(await ask(eve, other)).toEqual(nothing);
});

it("takes the name, kind and address that most people have, so one person can't change them", async () => {
	const [eve, town] = [await person("Eve"), newTown()];
	const near = { latitude: town.latitude + 0.03, longitude: -2.03 };
	const joker = await scorer(town, 9, {
		name: "AAA Buy my pills",
		kind: "AAA",
		address: "AAA",
		position: near,
	});
	// Saying it many times is still one person.
	for (const _ of [1, 2, 3]) {
		await send(
			joker,
			visit([joker.list], town, 9, { name: "AAA Buy my pills", kind: "AAA", address: "AAA" }),
		);
	}
	await scorer(town, 9);
	await scorer(town, 9);
	expect((await ask(eve, town)).places).toMatchObject([
		{ name: "Tile Street", kind: "Restaurant", address: "1 Tile Street", position: town },
	]);

	// When no two agree on a name, there is none to trust. An address can be missing.
	const other = newTown();
	const long = "x".repeat(1000);
	await scorer(other, 9, { name: "One", address: "One" });
	await scorer(other, 9, { name: "Two", address: long });
	await scorer(other, 9, { name: long, address: long });
	await scorer(other, 9, { name: long, address: { a: 1 } });
	await scorer(other, 9, { name: 7, address: undefined });
	await scorer(other, 9, { name: "  ", address: "" });
	await scorer(other, 9, { name: "", address: " " });
	expect(await ask(eve, other)).toEqual(nothing);
	await scorer(other, 9, { name: " Two ", address: undefined });
	const [place] = (await ask(eve, other)).places;
	expect(place).toMatchObject({ name: "Two", people: 8 });
	expect(place).not.toHaveProperty("address");
});

it("softens the worst words", async () => {
	const [eve, town] = [await person("Eve"), newTown()];
	for (const _ of [1, 2, 3]) {
		await scorer(town, 9, { name: "Shit Pies", address: "1 Shit Lane" });
	}
	expect((await ask(eve, town)).places).toMatchObject([
		{ name: "Shi* Pies", address: "1 Shi* Lane" },
	]);
});

it("puts the highest score first, then the most people, then the ID, and at most 100", async () => {
	const [eve, town] = [await person("Eve"), newTown()];
	const people = await Promise.all([1, 2, 3, 4].map(() => scorer(town, 5, { overtureId: "low" })));
	const scores: Array<[string, Array<number>]> = [
		["c", [9, 9, 9]],
		["b", [9, 9, 9]],
		// 9.0 once rounded, as the others, so what is shown decides.
		["d", [9, 9, 9, 8.9]],
		["best", [9.2, 9.2, 9.2]],
		["two", [10, 10]],
	];
	for (const [index, who] of people.entries()) {
		await send(
			who,
			...scores.flatMap(([overtureId, given]) =>
				index < given.length ? [visit([who.list], town, given[index], { overtureId })] : [],
			),
		);
	}
	const { places, more } = await ask(eve, town);
	expect(more).toBe(false);
	expect(places.map(({ overtureId, score, people: count }) => [overtureId, score, count])).toEqual([
		["best", 9.2, 3],
		["d", 9, 4],
		["b", 9, 3],
		["c", 9, 3],
		["low", 5, 4],
	]);

	const fill = async (from: number, to: number) => {
		for (const who of people.slice(0, 3)) {
			for (let start = from; start < to; start += 25) {
				await send(
					who,
					...Array.from({ length: Math.min(25, to - start) }, (_, n) =>
						visit([who.list], town, 6, { overtureId: `m${start + n}` }),
					),
				);
			}
		}
	};
	await fill(0, 95);
	expect(await ask(eve, town)).toMatchObject({ places: { length: 100 }, more: false });
	await fill(95, 96);
	const full = await ask(eve, town);
	expect(full).toMatchObject({ places: { length: 100 }, more: true });
	expect(full.places.some(({ overtureId }) => overtureId === "low")).toBe(false);
});

it("turns down a search that makes no sense, and anyone signed out", async () => {
	const eve = await person("Eve");
	const good = { latitude: 53, longitude: -2, km: 5 };
	for (const body of [
		undefined,
		null,
		[],
		"x",
		{},
		{ latitude: 53, longitude: -2 },
		{ ...good, km: 0 },
		{ ...good, km: 26 },
		{ ...good, latitude: 90 },
		{ ...good, latitude: {} },
		{ ...good, longitude: "west" },
	]) {
		expect([body, await eve.status("POST", path, body)]).toEqual([body, 400]);
	}
	const large = { ...good, more: "x".repeat(1024) };
	expect(await eve.status("POST", path, large)).toBe(
		await eve.status("POST", "/public/lists/search", large),
	);
	expect(await eve.status("POST", path, large)).toBeGreaterThanOrEqual(400);
	expect((await request("POST", path, undefined, good)).status).toBe(401);
	// The town may never be in an address.
	expect(await eve.status("GET", `${path}?latitude=53&longitude=-2&km=5`)).toBe(404);
});

it("logs nothing about the area, even when the database fails", async () => {
	const eve = await person("Eve");
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const prepare = env.DB.prepare.bind(env.DB);
	vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
		if (!sql.includes("FROM sessions")) {
			throw new Error("private detail");
		}
		return prepare(sql);
	});
	expect(await eve.status("POST", path, { latitude: 53, longitude: -2, km: 5 })).toBe(500);
	expect(log).not.toHaveBeenCalled();
	vi.restoreAllMocks();
});

it("reads no more rows than a search for lists in the same area", async () => {
	const [eve, town] = [await person("Eve"), newTown()];
	const far = { ...town, longitude: 1 };
	const people = await Promise.all(
		Array.from({ length: 12 }, () => scorer(town, 8, { overtureId: "p0" })),
	);
	for (const who of people) {
		await send(
			who,
			...Array.from({ length: 24 }, (_, n) =>
				visit([who.list], n < 16 ? town : far, 5 + (n % 5), { overtureId: `p${n}` }),
			),
		);
	}
	const readBy = async (at: string) => {
		const rows: Array<number> = [];
		const plans: Array<string> = [];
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
					const plan = await prepare(`EXPLAIN QUERY PLAN ${sql}`)
						.bind(...values)
						.all<{ detail: string }>();
					plans.push(...plan.results.map(({ detail }) => detail));
					return answer;
				};
				return bound;
			};
			return statement;
		});
		expect(await eve.status("POST", at, { ...town, km: 5 })).toBe(200);
		spy.mockRestore();
		expect(rows).toHaveLength(1);
		return { rows: rows[0] ?? 0, plans };
	};
	const lists = await readBy("/public/lists/search");
	const scores = await readBy(path);
	expect(scores.rows).toBeGreaterThan(0);
	expect(scores.rows).toBeLessThanOrEqual(lists.rows);
	expect(scores.plans.filter((step) => step.includes("diary_by_latitude"))).toHaveLength(1);
	const whole = /^SCAN (?:lists|diary|entry|who|people|list_\w+)\b/;
	expect(scores.plans.filter((step) => whole.test(step))).toEqual([]);
});
