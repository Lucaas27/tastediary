import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { pair, save, shareMeals, visit } from "./meal-makers.ts";
import { person } from "./people.ts";
import type { Person } from "./people.ts";

// Two people see each other's order of a dish once both chose the other for it, and nobody else ever does.

type Row = { dish: string; person: string; places?: Array<{ overtureId: string }> };
const position = { latitude: 53.48, longitude: -2.24 };
let visits = 0;
/** A visit that says where its place comes for ramen. */
const had = async (who: Person, overtureId: unknown, at: unknown, more: object = {}) => {
	const id = `best-${(visits += 1)}`;
	await save(
		who,
		id,
		visit({
			place: {
				name: `At ${String(overtureId)}`,
				kind: "Ramen",
				address: "1 High St",
				overtureId,
				position,
			},
			dishes: ["Secret miso ramen"],
			note: "Secret words",
			bests: [{ dish: "ramen", at }],
			...more,
		}),
	);
	return id;
};
const choose = (who: Person, people: Array<Person>, dish: unknown = "ramen") =>
	who.status("PUT", "/best-dishes", { dish, people: people.map(({ id }) => id) });
const read = async (who: Person) => {
	const response = await who.call("GET", "/best-dishes");
	expect(response.status).toBe(200);
	return response.json<{ mine: Array<Row>; theirs: Array<Row> }>();
};
const order = async (who: Person) =>
	(await read(who)).theirs.map(({ places }) => places?.map(({ overtureId }) => overtureId));
/** Sam and Ana, who both chose the other for ramen. */
async function both() {
	const { sam, ana } = await pair();
	expect(await choose(sam, [ana])).toBe(204);
	expect(await choose(ana, [sam])).toBe(204);
	return { sam, ana };
}

it("shows an order only once both chose each other for that dish", async () => {
	const { sam, ana } = await pair();
	await had(sam, "one", 1);
	expect(await read(ana)).toEqual({ mine: [], theirs: [] });
	expect(await choose(sam, [ana])).toBe(204);
	// Ana hears who asks and for what, and none of the places.
	expect(await read(ana)).toEqual({ mine: [], theirs: [{ dish: "ramen", person: sam.id }] });
	expect(await read(sam)).toEqual({ mine: [{ dish: "ramen", person: ana.id }], theirs: [] });
	// A yes for another dish isn't one for this.
	await choose(ana, [sam], "coffee");
	expect(await order(ana)).toEqual([undefined]);
	await choose(ana, [sam]);
	expect(await order(ana)).toEqual([["one"]]);
	await choose(sam, []);
	expect(await order(ana)).toEqual([]);
	expect((await read(sam)).theirs.every(({ places }) => places === undefined)).toBe(true);
});

it("gives the place and where it comes, and nothing else about the visit", async () => {
	const { sam, ana } = await both();
	await had(ana, "second", 2);
	await had(ana, "best", 0.5);
	await had(ana, "third", 3);
	// The same place once, a "No thanks", another dish, and things that no app sends.
	await had(ana, "best", 7);
	await had(ana, "declined", undefined);
	await had(ana, "broken", "1");
	await had(ana, "coffee", 1, { bests: [{ dish: "coffee", at: 1 }, "x", null] });
	await had(ana, "odd", 1, { bests: "ramen" });
	const text = await (await sam.call("GET", "/best-dishes")).text();
	expect(JSON.parse(text)).toMatchObject({ theirs: [{ dish: "ramen", person: ana.id }] });
	expect(await order(sam)).toEqual([["best", "second", "third"]]);
	expect((await read(sam)).theirs[0]?.places?.[0]).toEqual({
		overtureId: "best",
		name: "At best",
		kind: "Ramen",
		address: "1 High St",
		position,
	});
	for (const word of ["Secret", "2026-12-12", "2450", "score", "visitedOn", "0.5"]) {
		expect([word, text.includes(word)]).toEqual([word, false]);
	}
});

it("leaves out places added by hand, hidden scores and reported visits", async () => {
	const { sam, ana } = await both();
	await had(ana, undefined, 1);
	await had(ana, "", 2);
	await had(ana, "hidden", 3);
	const reported = await had(ana, "reported", 4);
	await had(ana, "shown", 5);
	await env.DB.batch([
		env.DB.prepare("INSERT INTO hidden_scores (person_id, overture_id) VALUES (?, 'hidden')").bind(
			ana.id,
		),
	]);
	expect(await order(sam)).toEqual([["reported", "shown"]]);
	const report = { personId: ana.id, entryId: reported, reason: "unkind" };
	expect(await sam.status("PUT", `/reports/${crypto.randomUUID()}`, report)).toBe(204);
	expect(await order(sam)).toEqual([["shown"]]);
});

it("ends for both with the table they share", async () => {
	for (const end of [
		(sam: Person, ana: Person) => sam.status("DELETE", `/sharing/people/${ana.id}`),
		(sam: Person, ana: Person) => ana.status("DELETE", `/sharing/people/${sam.id}`),
		(sam: Person, ana: Person) => ana.status("PUT", `/blocks/${sam.id}`),
		(_: Person, ana: Person) => ana.status("POST", "/me/delete", {}),
	]) {
		const { sam, ana } = await both();
		await had(ana, "one", 1);
		expect(await order(sam)).toEqual([["one"]]);
		expect(await end(sam, ana)).toBe(204);
		expect(await read(sam)).toEqual({ mine: [], theirs: [] });
	}
});

it("doesn't come back by itself when they share a table again", async () => {
	const { sam, ana } = await both();
	await sam.status("DELETE", `/sharing/people/${ana.id}`);
	await shareMeals(sam, ana);
	expect(await read(sam)).toEqual({ mine: [], theirs: [] });
});

it("shows nothing of someone suspended", async () => {
	const { sam, ana } = await both();
	await had(ana, "one", 1);
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(ana.id).run();
	expect((await read(sam)).theirs).toEqual([]);
});

it("takes only people at your table, and only a dish as the app writes it", async () => {
	const { sam, ana } = await pair();
	const eve = await person("Eve");
	expect(await choose(sam, [ana, eve])).toBe(204);
	expect((await read(sam)).mine).toEqual([{ dish: "ramen", person: ana.id }]);
	expect(await read(eve)).toEqual({ mine: [], theirs: [] });
	for (const dish of ["fish_and_chips", "flat white", "crème brûlée", "寿司"]) {
		expect([dish, await choose(sam, [ana], dish)]).toEqual([dish, 204]);
	}
	for (const dish of ["", " ramen", "Ra;men", "x".repeat(61), 4, null]) {
		expect([dish, await choose(sam, [ana], dish)]).toEqual([dish, 400]);
	}
	for (const people of [undefined, "x", [1], Array.from({ length: 21 }, () => "x")]) {
		expect(await sam.status("PUT", "/best-dishes", { dish: "ramen", people })).toBe(400);
	}
	expect((await sam.call("GET", "/best-dishes")).headers.get("cache-control")).toContain(
		"no-store",
	);
});

it("keeps to a number of dishes", async () => {
	const { sam, ana } = await pair();
	await env.DB.batch(
		Array.from({ length: 50 }, (_, index) =>
			env.DB.prepare("INSERT INTO best_with (person_id, other_id, dish) VALUES (?, ?, ?)").bind(
				sam.id,
				ana.id,
				`dish ${index}`,
			),
		),
	);
	await choose(sam, [ana], "one more");
	expect((await read(sam)).mine).toHaveLength(50);
	// One of those can still change.
	expect(await choose(sam, [], "dish 1")).toBe(204);
	await choose(sam, [ana], "one more");
	expect((await read(sam)).mine.map(({ dish }) => dish)).toContain("one more");
});

it("says nothing of an order in a meal or a list that others see", async () => {
	const { sam, ana, tag } = await pair();
	const list = await sam.make("Open", "public");
	await had(sam, "one", 1, { sharedWith: [tag], lists: [list] });
	for (const path of ["/meals", `/public/lists/${list}`]) {
		const text = await (await ana.call("GET", path)).text();
		expect([path, text.includes("At one"), text.includes("bests")]).toEqual([path, true, false]);
	}
});
