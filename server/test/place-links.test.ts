import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { save, shareMeals, visit as meal } from "./meal-makers.ts";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

type Answer = { links: Record<string, Array<string>>; next?: number };
type Position = { longitude: number; latitude: number };

const version = "2026-12-28-0511";
const idOf = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
/** The middle of Manchester, in the square 4045-2650. */
const here: Position = { longitude: -2.2374, latitude: 53.4809 };
const packed = ["cafe.example", "/menu"];
const row = (id: string, links?: unknown, name = "Test Café") => [
	id,
	name,
	"Coffee",
	String.raw`1 [Example] St, \ "M1"`,
	here.longitude,
	here.latitude,
	0.9,
	["Coffee"],
	"",
	links,
];

async function putSquare(name: string, places: Array<unknown>, padding = "") {
	const body = new Blob([JSON.stringify({ places, padding })]).stream();
	const file = await new Response(body.pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
	await env.PLACES.put(`versions/${version}/${name}.json`, file);
	return file.byteLength;
}
/** Text that hardly gets smaller, so that a test can make a file of any size. */
const noise = (kilobytes: number) =>
	Array.from({ length: kilobytes }, () =>
		crypto.getRandomValues(new Uint8Array(768)).toBase64(),
	).join("");

beforeEach(async () => {
	await env.PLACES.put("current.json", JSON.stringify({ version }));
	await putSquare("4045-2650", [
		// What stands before the one we look for can hold anything.
		row(idOf(9), undefined, `Fake ["${idOf(1)}", "x"]`),
		row(idOf(1), packed),
		row(idOf(2)),
		row(idOf(3), ["other.example"]),
	]);
});
afterEach(async () => {
	vi.restoreAllMocks();
	const { objects } = await env.PLACES.list();
	await env.PLACES.delete(objects.map(({ key }) => key));
});

const body = (list: string, place: object) => ({
	place: { name: "Whatever they wrote", kind: "Coffee", position: here, ...place },
	visitedOn: "2026-12-20",
	score: 9,
	dishes: [],
	photos: [],
	people: [],
	lists: [list],
});
let time = 1;
const put = async (who: Person, list: string, ...places: Array<object>) => {
	time += 1;
	const changes = places.map((place, index) => ({
		id: `${time}-${index}`,
		kind: "visit",
		changedAt: time,
		body: body(list, place),
	}));
	for (let start = 0; start < changes.length; start += 25) {
		const some = changes.slice(start, start + 25);
		expect(await who.status("POST", "/diary/changes", { changes: some })).toBe(204);
	}
};
const ask = async (who: Person, path: string) => {
	const response = await who.call("GET", path);
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	return response.json<Answer>();
};
const inList = (list: string) => `/lists/${list}/place-links`;
const inPublic = (list: string) => `/public/lists/${list}/place-links`;

async function shared(audience = "people") {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const list = await alex.make("Us", audience);
	await join(sam, await alex.link(list));
	await put(alex, list, { overtureId: idOf(1) });
	return { alex, sam, eve, list };
}

it("gives the links of a list's places from our own files", async () => {
	const { alex, sam, list } = await shared();
	await put(alex, list, { overtureId: idOf(2) });
	const answer = { links: { [idOf(1)]: packed } };
	expect(await ask(sam, inList(list))).toEqual(answer);
	expect(await ask(alex, inList(list))).toEqual(answer);
});

it("gives those of a place to try to the people in the list, and not outside it", async () => {
	const { alex, sam, eve, list } = await shared("public");
	const want = { ...body(list, { overtureId: idOf(3) }), visitedOn: undefined };
	const changes = [{ id: "want", kind: "want", changedAt: 1, body: want }];
	expect(await alex.status("POST", "/diary/changes", { changes })).toBe(204);
	expect(Object.keys((await ask(sam, inList(list))).links)).toEqual([idOf(1), idOf(3)]);
	expect(Object.keys((await ask(eve, inPublic(list))).links)).toEqual([idOf(1)]);
});

const mayNot = async (who: Person, path: string) =>
	expect([path, await who.status("GET", path)]).toEqual([path, 404]);

it("opens for the same people as the list does", async () => {
	const { alex, sam, eve, list } = await shared();
	await mayNot(eve, inList(list));
	await mayNot(eve, inPublic(list));
	await mayNot(sam, inPublic(list));
	await mayNot(alex, inList("made-up"));

	const say = (audience: string) => alex.status("PUT", `/lists/${list}`, { name: "Us", audience });
	await say("me");
	await mayNot(sam, inList(list));
	expect((await ask(alex, inList(list))).links).not.toEqual({});

	await say("public");
	await mayNot(eve, inList(list));
	expect((await ask(eve, inPublic(list))).links).toEqual({ [idOf(1)]: packed });
	expect(await eve.status("PUT", `/blocks/${alex.id}`)).toBe(204);
	await mayNot(eve, inPublic(list));
	expect(await sam.status("DELETE", `/lists/${list}/people/${sam.id}`)).toBe(204);
	await mayNot(sam, inList(list));
});

it("leaves out what a person can't see in the list", async () => {
	const { alex, sam, eve, list } = await shared("public");
	await put(sam, list, { overtureId: idOf(3) });
	// Sam hasn't agreed to be shown to everyone.
	expect((await ask(eve, inPublic(list))).links).toEqual({ [idOf(1)]: packed });
	expect(Object.keys((await ask(alex, inList(list))).links)).toHaveLength(2);

	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(sam.id).run();
	expect(Object.keys((await ask(alex, inList(list))).links)).toEqual([idOf(1)]);
	// Someone suspended can still read.
	expect(await sam.status("GET", inList(list))).toBe(
		await sam.status("GET", `/lists/${list}/entries`),
	);
});

it("gives those of the meals someone may see, and of no other", async () => {
	const [sam, ana, eve] = [await person("Sam"), await person("Ana"), await person("Eve")];
	const agreement = await shareMeals(sam, ana);
	const at = (id: string, sharedWith: Array<object>) =>
		save(
			sam,
			id,
			meal({ place: { name: "Café", kind: "Coffee", overtureId: id, position: here }, sharedWith }),
		);
	await at(idOf(1), [{ id: ana.id, name: "Ana", agreement }]);
	await at(idOf(3), []);
	expect(await ask(ana, "/meals/place-links")).toEqual({ links: { [idOf(1)]: packed } });
	expect(await ask(eve, "/meals/place-links")).toEqual({ links: {} });
	expect(await ana.status("PUT", `/blocks/${sam.id}`)).toBe(204);
	expect(await ask(ana, "/meals/place-links")).toEqual({ links: {} });
});

it.each<[string, object]>([
	["an ID that isn't there", { overtureId: idOf(8) }],
	["a real ID somewhere else", { overtureId: idOf(1), position: { longitude: 0, latitude: 51 } }],
	["an ID that isn't one", { overtureId: 'x","' }],
	[
		"another file's name",
		{ overtureId: idOf(1), position: { longitude: "../current", latitude: 1 } },
	],
	[
		"a position as text",
		{ overtureId: idOf(1), position: { longitude: "-2.2374", latitude: "53.4809" } },
	],
	[
		"a position off the map",
		{ overtureId: idOf(1), position: { longitude: 1e300, latitude: -91 } },
	],
	["no position", { overtureId: idOf(1), position: null }],
	["an ID of the wrong type", { overtureId: { a: [idOf(1)] } }],
	["links of their own", { overtureId: idOf(2), links: ["evil.example"], website: "evil.example" }],
])("shows nothing for %s", async (_, place) => {
	const alex = await person("Alex");
	const list = await alex.make();
	await put(alex, list, place);
	expect(await ask(alex, inList(list))).toEqual({ links: {} });
});

it("opens a few squares in each request, those with the most places first", async () => {
	const alex = await person("Alex");
	const list = await alex.make();
	const places = Array.from({ length: 50 }, (_, index) => ({
		overtureId: idOf(100 + index),
		position: { longitude: -5 + index / 10, latitude: 52 },
	}));
	await put(alex, list, ...places, { overtureId: idOf(1) }, { overtureId: idOf(3) });
	const get = vi.spyOn(env.PLACES, "get");
	const first = await ask(alex, inList(list));
	expect(first).toEqual({ links: { [idOf(1)]: packed, [idOf(3)]: ["other.example"] }, next: 8 });
	expect(get).toHaveBeenCalledTimes(10);
	const opened = [];
	for (let next: number | undefined = 0; next !== undefined;) {
		opened.push(next);
		({ next } = await ask(alex, `${inList(list)}?from=${next}`));
	}
	expect(opened).toEqual([0, 8, 16, 24, 32]);
});

it.each(["40", "-1", "1e1", "x", "999999", ""])("opens nothing from square %s", async (from) => {
	const { alex, list } = await shared();
	const get = vi.spyOn(env.PLACES, "get");
	expect(await ask(alex, `${inList(list)}?from=${from}`)).toEqual({ links: {} });
	expect(get).not.toHaveBeenCalled();
});

it("stops before it has opened too much, and never opens the largest files", async () => {
	const alex = await person("Alex");
	const list = await alex.make();
	const at = [-3, -2.5, -1.5, -1].map((longitude) => ({ longitude, latitude: 52 }));
	const names = ["4027-2705", "4039-2705", "4061-2705", "4073-2705"];
	const kilobytes = [100, 400, 100, 20];
	for (const [index, name] of names.entries()) {
		await putSquare(
			name,
			[row(idOf(index + 1), [`${index}.example`])],
			noise(kilobytes[index] ?? 0),
		);
	}
	await put(
		alex,
		list,
		...at.map((position, index) => ({ overtureId: idOf(index + 1), position })),
	);
	expect(await ask(alex, inList(list))).toEqual({ links: { [idOf(1)]: ["0.example"] }, next: 2 });
	expect(await ask(alex, `${inList(list)}?from=2`)).toEqual({
		links: { [idOf(3)]: ["2.example"], [idOf(4)]: ["3.example"] },
	});
});

it("gives the rest when a file is broken or missing, and never logs which", async () => {
	const { alex, list } = await shared();
	await put(alex, list, { overtureId: idOf(4), position: { longitude: -3, latitude: 52 } });
	await env.PLACES.put(`versions/${version}/4027-2705.json`, "not compressed");
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	expect(await ask(alex, inList(list))).toEqual({ links: { [idOf(1)]: packed } });
	expect(log).not.toHaveBeenCalled();
	await env.PLACES.delete("current.json");
	expect(await ask(alex, inList(list))).toEqual({ links: {} });
	// The list itself needs none of it.
	expect(await alex.status("GET", `/lists/${list}/entries`)).toBe(200);
});
