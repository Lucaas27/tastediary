import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { linksFile, squareNumber } from "../../place-data/src/links-file.ts";
import { openIndex, readLinks } from "../src/links-file.ts";
import { person } from "./people.ts";
import type { Person } from "./people.ts";

const version = "2026-12-28-1800";
const folder = `versions/${version}`;
const idOf = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
type Rows = Parameters<typeof linksFile>[0];
type Row = NonNullable<ReturnType<Rows["get"]>>[number];
const row = (number: number, site = `${number}.example`): Row => [
	idOf(number),
	"Café",
	"Coffee",
	"",
	0,
	0,
	0.9,
	null,
	null,
	[site],
];
/** Puts the two files that the job makes of these squares in the bucket. */
async function put(squares: Record<string, Array<Row>>) {
	const rows: Rows = new Map(Object.entries(squares));
	const { index, lines } = linksFile(rows);
	await env.PLACES.put(`${folder}/links`, lines);
	await env.PLACES.put(`${folder}/links-index`, index);
	await env.PLACES.put("current.json", JSON.stringify({ version }));
}
const find = async (places: Array<[square: string, number: number]>, from = 0) => {
	const index = await openIndex(env.PLACES, folder);
	const wanted = places.map(([name, number]) => ({
		square: squareNumber(name),
		id: idOf(number),
	}));
	const answer = index && (await readLinks(env.PLACES, folder, index, wanted, from));
	return answer && { ...answer, links: Object.fromEntries(answer.links) };
};
const range = (from: number, to: number) =>
	Array.from({ length: to - from }, (_, index) => from + index);

afterEach(async () => {
	vi.restoreAllMocks();
	const { objects } = await env.PLACES.list();
	await env.PLACES.delete(objects.map(({ key }) => key));
});

it("finds every place, the first and last too, and none that isn't there", async () => {
	await put({
		"10-1": range(100, 150).map((number) => row(number)),
		"11-1": [row(200, "café.example")],
		"5-2": range(300, 333).map((number) => row(number)),
	});
	const all: Array<[string, number]> = [
		...range(100, 150).map((number): [string, number] => ["10-1", number]),
		["11-1", 200],
		...range(300, 333).map((number): [string, number] => ["5-2", number]),
	];
	const { links = {} } = (await find(all)) ?? {};
	expect(Object.keys(links)).toHaveLength(84);
	expect(links[idOf(100)]).toEqual(["100.example"]);
	expect(links[idOf(149)]).toEqual(["149.example"]);
	expect(links[idOf(200)]).toEqual(["café.example"]);
	expect(links[idOf(332)]).toEqual(["332.example"]);
	// Before the first, after the last, in the wrong square, and in squares that aren't there.
	const none = await find([
		["9-1", 100],
		["10-1", 1],
		["10-1", 150],
		["10-1", 200],
		["5-2", 999],
		["6-2", 300],
	]);
	expect(none).toEqual({ links: {}, next: 6 });
});

it("shares a read between squares close to each other, and leaves the rest for later", async () => {
	const long = "x".repeat(150_000);
	await put(Object.fromEntries(range(0, 30).map((number) => [`${number}-1`, [row(number, long)]])));
	const get = vi.spyOn(env.PLACES, "get");
	const places = range(0, 30).map((number): [string, number] => [`${number}-1`, number]);
	const first = await find(places);
	// Three of them fit in one read.
	expect(Object.keys(first?.links ?? {})).toHaveLength(18);
	expect(first?.next).toBe(18);
	expect(get).toHaveBeenCalledTimes(7);
	const second = await find(places, 18);
	expect(Object.keys(second?.links ?? {})).toHaveLength(12);
	expect(second?.next).toBe(30);
});

it("never reads what is far between two squares", async () => {
	await put({ "1-1": [row(1)], "2-1": [row(2, "x".repeat(70_000))], "3-1": [row(3)] });
	const get = vi.spyOn(env.PLACES, "get");
	const answer = await find([
		["1-1", 1],
		["3-1", 3],
	]);
	expect(Object.keys(answer?.links ?? {})).toHaveLength(2);
	expect(get).toHaveBeenCalledTimes(3);
});

it("reads a square that is larger than a read may be", async () => {
	const long = "x".repeat(700_000);
	await put({ "1-1": [row(1, long), row(2, long)], "2-1": [row(3)] });
	const answer = await find([
		["1-1", 1],
		["1-1", 2],
		["2-1", 3],
	]);
	expect(Object.keys(answer?.links ?? {})).toHaveLength(3);
});

it("looks for 500 places at most in one request", async () => {
	await put({ "1-1": range(0, 700).map((number) => row(number)) });
	const places = range(0, 700).map((number): [string, number] => ["1-1", number]);
	expect((await find(places))?.next).toBe(500);
	expect(Object.keys((await find(places, 500))?.links ?? {})).toHaveLength(200);
});

it.each([
	["empty", ""],
	["cut off", "x".repeat(23)],
	["too short", "x".repeat(8)],
])("goes back to the squares when the index is %s", async (_, index) => {
	await env.PLACES.put(`${folder}/links-index`, index);
	expect(await openIndex(env.PLACES, folder)).toBeUndefined();
});

it.each([
	["missing", undefined],
	["cut off", (lines: string) => lines.slice(0, 60)],
	["without line ends", (lines: string) => lines.replaceAll("\n", " ")],
	["something else", (lines: string) => "{".repeat(lines.length)],
	["only line ends", (lines: string) => "\n".repeat(lines.length)],
])("ends without an error when the lines are %s", async (_, damage) => {
	await put({ "1-1": range(0, 9).map((number) => row(number)) });
	const lines = await (await env.PLACES.get(`${folder}/links`))?.text();
	await env.PLACES.delete(`${folder}/links`);
	if (damage) {
		await env.PLACES.put(`${folder}/links`, damage(lines ?? ""));
	}
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const answer = await find(range(0, 9).map((number) => ["1-1", number]));
	expect(answer?.next).toBe(9);
	expect(Object.keys(answer?.links ?? {}).length).toBeLessThan(9);
	expect(log).not.toHaveBeenCalled();
});

const here = { longitude: -2.2374, latitude: 53.4809 };
async function listWith(who: Person, places: Array<object>) {
	const list = await who.make();
	const changes = places.map((place, index) => ({
		id: `visit-${index}`,
		kind: "visit",
		changedAt: 1,
		body: {
			place: { name: "Café", kind: "Coffee", position: here, ...place },
			visitedOn: "2026-12-20",
			dishes: [],
			photos: [],
			people: [],
			lists: [list],
		},
	}));
	expect(await who.status("POST", "/diary/changes", { changes })).toBe(204);
	return `/lists/${list}/place-links`;
}

it("finds a place among thousands that were added by hand", async () => {
	await put({ "4045-2650": [row(1)] });
	const alex = await person("Alex");
	const path = await listWith(alex, [{ overtureId: idOf(1) }]);
	const list = path.split("/")[2];
	const byHand = JSON.stringify({ place: { position: here } });
	// Each somewhere else, and more of them than one list may ask about.
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO diary (person_id, id, kind, body, changed_at, seq)
			WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2100)
			SELECT ?1, 'hand-' || i, 'visit', json_set(?2, '$.place.position.longitude', i / 1000.0), 1, i + 100
			FROM n`,
		).bind(alex.id, byHand),
		env.DB.prepare(
			`INSERT INTO list_entries (list_id, person_id, entry_id)
			SELECT ?2, person_id, id FROM diary WHERE person_id = ?1 AND id LIKE 'hand-%'`,
		).bind(alex.id, list),
	]);
	expect(await (await alex.call("GET", path)).json()).toEqual({
		links: { [idOf(1)]: ["1.example"] },
	});
});

it("answers for a list from it, without opening a square", async () => {
	await put({ "4045-2650": [row(1), row(2)], "4096-2650": [row(3)] });
	const alex = await person("Alex");
	const path = await listWith(alex, [
		{ overtureId: idOf(1) },
		{ overtureId: idOf(2), position: { longitude: 1, latitude: 52 } },
		{ overtureId: idOf(3), position: { longitude: 0.01, latitude: 53.4809 } },
		{ overtureId: idOf(4) },
		{ overtureId: 'x"' },
	]);
	const get = vi.spyOn(env.PLACES, "get");
	const answer = await (await alex.call("GET", path)).json();
	// The second is a real place, but not where they say.
	expect(answer).toEqual({ links: { [idOf(1)]: ["1.example"], [idOf(3)]: ["3.example"] } });
	expect(get.mock.calls.map(([key]) => key)).toEqual([
		"current.json",
		`${folder}/links-index`,
		`${folder}/links`,
	]);
	expect(await (await person("Eve")).status("GET", path)).toBe(404);
	for (const from of ["4", "99999", "-1", "x"]) {
		expect(await (await alex.call("GET", `${path}?from=${from}`)).json()).toEqual({ links: {} });
	}
});
