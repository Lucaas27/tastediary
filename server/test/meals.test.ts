import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { person } from "./people.ts";
import type { Person } from "./people.ts";

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM people").run();
});

type Tag = { id: string; name: string; agreement: string };

/** Makes these two share meals, and gives the key that a tag needs. */
async function shareMeals(one: Person, other: Person) {
	const { code } = await (
		await one.call("POST", "/sharing/links", { names: [], meals: true })
	).json<{ code: string }>();
	expect(await other.status("POST", "/sharing/join", { code, names: [], meals: true })).toBe(200);
	return keyOf(one, other);
}
async function keyOf(one: Person, other: Person) {
	const { people } = await (
		await one.call("GET", "/sharing")
	).json<{ people: Array<{ id: string; agreement: string }> }>();
	return people.find(({ id }) => id === other.id)?.agreement ?? "";
}
let time = 1_700_000_000_000;
const visit = (more: object = {}) => ({
	place: { id: "p1", name: "Noodle Yard", kind: "Ramen", overtureId: "uk-1", createdAt: "x" },
	visitedOn: "2026-12-12",
	score: 9,
	pricePence: 2450,
	dishes: ["Miso ramen"],
	people: ["Ana"],
	photos: [],
	createdAt: "x",
	...more,
});
const save = async (who: Person, id: string, body: object | null) =>
	expect(
		await who.status("POST", "/diary/changes", {
			changes: [{ id, kind: "visit", changedAt: (time += 1), body }],
		}),
	).toBe(204);
const filed = async () =>
	(
		await env.DB.prepare(
			"SELECT visit_id, other_id FROM meal_people WHERE not_there = 0 ORDER BY visit_id, other_id",
		).all<{ visit_id: string; other_id: string }>()
	).results.map(({ visit_id, other_id }) => `${visit_id} ${other_id}`);

async function pair() {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const agreement = await shareMeals(sam, ana);
	const tag: Tag = { id: ana.id, name: "Ana", agreement };
	return { sam, ana, tag };
}

it("shares a meal with someone tagged by the key of today", async () => {
	const { sam, ana, tag } = await pair();
	await save(sam, "v1", visit({ sharedWith: [tag] }));
	expect(await filed()).toEqual([`v1 ${ana.id}`]);
	await save(sam, "v1", visit({ sharedWith: [tag], score: 8 }));
	expect(await filed()).toEqual([`v1 ${ana.id}`]);
	await save(sam, "v1", visit({ sharedWith: [] }));
	expect(await filed()).toEqual([]);
});

it("shares with nobody by another key, a name that isn't on the visit, or a stranger's ID", async () => {
	const { sam, ana, tag } = await pair();
	const eve = await person("Eve");
	const tags = [
		{ ...tag, agreement: "old" },
		{ ...tag, name: "Annie" },
		{ ...tag, id: eve.id },
		{ id: ana.id, name: "Ana" },
	];
	for (const [index, one] of tags.entries()) {
		await save(sam, `v${index}`, visit({ sharedWith: [one] }));
	}
	await save(sam, "right", visit({ sharedWith: [tag] }));
	expect(await filed()).toEqual([`right ${ana.id}`]);
});

it("saves a visit whose tags make no sense, and shares it with nobody", async () => {
	const { sam, tag } = await pair();
	for (const sharedWith of ["Ana", 7, null, {}, ["Ana", 7, null, []], { tag }]) {
		await save(sam, "v1", visit({ sharedWith }));
	}
	expect(await filed()).toEqual([]);
	await save(sam, "v1", visit({ sharedWith: ["Ana", tag] }));
	expect(await filed()).toHaveLength(1);
});

it("stops when an older app takes the name off, which leaves the tag as it was", async () => {
	const { sam, tag } = await pair();
	await save(sam, "v1", visit({ sharedWith: [tag] }));
	expect(await filed()).toHaveLength(1);
	await save(sam, "v1", visit({ sharedWith: [tag], people: ["Tom"] }));
	expect(await filed()).toEqual([]);
});

it("goes with the visit", async () => {
	const { sam, tag } = await pair();
	await save(sam, "v1", visit({ sharedWith: [tag] }));
	expect(await filed()).toHaveLength(1);
	await env.DB.prepare("UPDATE meal_people SET not_there = 1").run();
	await save(sam, "v1", null);
	expect(await env.DB.prepare("SELECT count(*) AS n FROM meal_people").first("n")).toBe(0);
});

it("doesn't add someone again who said they weren't there", async () => {
	const { sam, tag } = await pair();
	await save(sam, "v1", visit({ sharedWith: [tag] }));
	expect(await filed()).toHaveLength(1);
	await env.DB.prepare("UPDATE meal_people SET not_there = 1").run();
	await save(sam, "v1", visit({ sharedWith: [], people: [] }));
	await save(sam, "v1", visit({ sharedWith: [tag], score: 5 }));
	expect(await filed()).toEqual([]);
});

it("brings back no meal when two people stop and agree again", async () => {
	const { sam, ana, tag } = await pair();
	await save(sam, "v1", visit({ sharedWith: [tag] }));
	expect(await ana.status("DELETE", `/sharing/people/${sam.id}`)).toBe(204);
	expect(await filed()).toEqual([]);
	const agreement = await shareMeals(sam, ana);
	await save(sam, "v1", visit({ sharedWith: [tag], score: 7 }));
	expect(await filed()).toEqual([]);
	await save(sam, "v1", visit({ sharedWith: [{ ...tag, agreement }] }));
	expect(await filed()).toEqual([`v1 ${ana.id}`]);
});

it("ends both ways with a block", async () => {
	const { sam, ana, tag } = await pair();
	await save(sam, "v1", visit({ sharedWith: [tag] }));
	await save(
		ana,
		"w1",
		visit({ people: ["Sam"], sharedWith: [{ ...tag, id: sam.id, name: "Sam" }] }),
	);
	expect(await filed()).toHaveLength(2);
	expect(await ana.status("PUT", `/blocks/${sam.id}`)).toBe(204);
	expect(await filed()).toEqual([]);
});

it("shares one visit with 20 people at most", async () => {
	const sam = await person("Sam");
	const tags: Array<Tag> = [];
	for (let made = 0; made < 21; made += 1) {
		const other = await person(`P${made}`);
		// Straight into the database, because the server lets nobody share with this many.
		await env.DB.prepare(
			"INSERT INTO sharing (person_id, other_id, meals, agreement) VALUES (?1, ?2, 1, ?2), (?2, ?1, 1, ?2)",
		)
			.bind(sam.id, other.id)
			.run();
		tags.push({ id: other.id, name: `P${made}`, agreement: other.id });
	}
	await save(sam, "v1", visit({ people: tags.map(({ name }) => name), sharedWith: tags }));
	expect(await filed()).toHaveLength(20);
});
