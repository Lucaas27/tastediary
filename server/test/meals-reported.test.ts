import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { run } from "../safety/commands.ts";
import type { Step } from "../safety/commands.ts";
import { pair, save, visit } from "./meal-makers.ts";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM reports").run();
	await env.DB.prepare("DELETE FROM people").run();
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
type HeldMeal = { id: string; people: Array<string>; note: string | null };
const send = async (who: Person, body: object) => {
	const id = crypto.randomUUID();
	return { id, status: await who.status("PUT", `/reports/${id}`, { reason: "unkind", ...body }) };
};
const seen = async (who: Person) =>
	(await (await who.call("GET", "/meals")).json<{ meals: Array<unknown> }>()).meals.length;
const stored = (id: string) =>
	env.DB.prepare("SELECT words, kept FROM reports WHERE id = ?")
		.bind(id)
		.first<{ words: string | null; kept: string | null }>();
const heldOf = async (id: string, what: string) =>
	(
		await env.DB.prepare("SELECT body FROM held_things WHERE report_id = ? AND what = ?")
			.bind(id, what)
			.all<{ body: string }>()
	).results
		.map(({ body }): { body: HeldMeal } => ({ body: JSON.parse(body) }))
		.map(({ body }) => body);

/** Sam's meal with Ana, with a photo and words for her to see. */
async function meal(more: object = {}) {
	const { sam, ana, tag } = await pair();
	const body = visit({
		note: "Unkind words",
		noteShared: true,
		dishRatings: [{ dish: "Miso ramen", rating: "loved" }],
		photos: ["a.jpg"],
		sharedWith: [tag],
		...more,
	});
	await save(sam, "v1", body);
	const photo = `people/${sam.id}/visits/v1/a.jpg`;
	await env.PHOTOS.put(photo, "as it was");
	return { sam, ana, tag, body, about: { personId: sam.id, entryId: "v1" } };
}

it("keeps what a guest saw of a meal they report, after its author deletes it", async () => {
	const { sam, ana, about } = await meal();
	const { id, status } = await send(ana, about);
	expect(status).toBe(204);
	await save(sam, "v1", null);
	const { words, kept } = (await stored(id)) ?? {};
	expect(words).toBe("Unkind words");
	expect(JSON.parse(kept ?? "")).toMatchObject({
		visit: {
			place: { name: "Noodle Yard" },
			dishes: ["Miso ramen"],
			dishRatings: [{ dish: "Miso ramen", rating: "loved" }],
		},
		photos: ["a.jpg"],
	});
	for (const secret of ["2450", "sharedWith", "agreement"]) {
		expect(kept).not.toContain(secret);
	}
	const copy = await env.PHOTOS.get(`people/${sam.id}/reports/${id}/a.jpg`);
	expect(await copy?.text()).toBe("as it was");
});

it("copies nothing of a visit that is shared with nobody, and answers the same", async () => {
	const { sam, ana, about } = await meal();
	await save(sam, "v2", visit({ note: "Only mine" }));
	const { id, status } = await send(ana, { ...about, entryId: "v2" });
	expect(status).toBe(204);
	expect(await stored(id)).toEqual({ words: null, kept: '{"photos":[]}' });
});

it("turns down a comment that is in no list", async () => {
	const { ana, about } = await meal();
	expect((await send(ana, { ...about, commentId: "c1" })).status).toBe(400);
});

it("takes a reported meal from everyone's app, for good, and leaves the diary", async () => {
	const { sam, ana, about, body } = await meal();
	const eve = await person("Eve");
	const { id } = await send(eve, about);
	expect(await seen(ana)).toBe(1);
	expect(await type(`live take-out ${id}`)).toContain("Takes this of Sam’s");
	expect(await seen(ana)).toBe(0);
	await save(sam, "v1", { ...body, score: 3 });
	expect(await seen(ana)).toBe(0);
	const left = "SELECT count(*) AS n FROM diary WHERE id = 'v1' AND body IS NOT NULL";
	expect(await env.DB.prepare(left).first("n")).toBe(1);
	expect(await type(`live take-out ${id}`)).toContain("Close the report instead");
});

it("takes a visit from a list and from a meal, whichever of the two reports we act on", async () => {
	for (const isFromList of [true, false]) {
		const { sam, ana, about, body } = await meal();
		const bob = await person("Bob");
		const list = await sam.make();
		expect(await join(bob, await sam.link(list))).toBe(200);
		await save(sam, "v1", { ...body, lists: [list] });
		const fromList = await send(bob, { ...about, listId: list });
		const fromMeal = await send(await person("Eve"), about);
		expect([fromList.status, fromMeal.status]).toEqual([204, 204]);
		expect(await seen(ana)).toBe(1);
		const { id } = isFromList ? fromList : fromMeal;
		expect(await type(`live take-out ${id}`)).toMatch(/everyone else at that visit.*1 list/s);
		expect(await seen(ana)).toBe(0);
		const out = "SELECT taken_out FROM list_entries WHERE list_id = ?";
		expect(await env.DB.prepare(out).bind(list).first("taken_out")).toBe(1);
	}
});

it("holds a reported meal, and other meals of the two weeks before, with who saw them", async () => {
	const { sam, ana, tag, about } = await meal();
	await save(sam, "v2", visit({ sharedWith: [tag], photos: ["b.jpg"], note: "Only mine" }));
	await save(sam, "v3", visit({ note: "Shared with nobody" }));
	const now = "changed_at = unixepoch() * 1000";
	await env.DB.prepare(`UPDATE diary SET ${now}`).run();
	const { id } = await send(ana, { ...about, reason: "child_in_danger" });
	expect(await heldOf(id, "meal")).toEqual([]);
	await type(`live hold ${id}`);
	const held = await heldOf(id, "meal");
	expect(held).toMatchObject([
		{
			id: "v1",
			people: [ana.id],
			note: "Unkind words",
			dishRatings: [{ dish: "Miso ramen", rating: "loved" }],
		},
		{ id: "v2", people: [ana.id], note: null },
	]);
	for (const secret of ["2450", "Only mine", "Shared with nobody", "agreement"]) {
		expect(JSON.stringify(held)).not.toContain(secret);
	}
	const { results } = await env.DB.prepare("SELECT name FROM held_files WHERE report_id = ?")
		.bind(id)
		.all<{ name: string }>();
	expect(results.map(({ name }) => name).toSorted()).toEqual(["reported-a.jpg", "shared-v2-b.jpg"]);
});
