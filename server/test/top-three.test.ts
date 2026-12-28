import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { pair, save, shareMeals, visit } from "./meal-makers.ts";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";
import { wereTogether } from "../src/safety.ts";

type Best = { overtureId: string; name: string; kind: string; address: string; score: number };

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM people").run();
});

let visits = 0;
const went = (who: Person, overtureId: unknown, score: unknown, more: object = {}) =>
	save(
		who,
		`v${(visits += 1)}`,
		visit({
			score,
			place: { name: `At ${String(overtureId)}`, kind: "Ramen", address: "1 High St", overtureId },
			...more,
		}),
	);
const show = async (who: Person, shown: boolean) =>
	expect(await who.status("PUT", "/me/top-three", { shown })).toBe(204);
const seen = async (who: Person, other: Person) => {
	const response = await who.call("GET", `/people/${other.id}/top-three`);
	expect(response.status).toBe(200);
	return (await response.json<{ places: Array<Best> }>()).places;
};
const names = async (who: Person, other: Person) =>
	(await seen(who, other)).map(({ overtureId }) => overtureId);
/** Ana, who has been to one place and shows it to whoever may see it. */
async function withPlace(name = "Ana") {
	const ana = await person(name);
	await went(ana, "tile", 9);
	await show(ana, true);
	return ana;
}
const shareScores = (one: Person, other: Person) =>
	env.DB.batch(
		[
			[one.id, other.id],
			[other.id, one.id],
		].map((ids) =>
			env.DB.prepare("INSERT INTO sharing (person_id, other_id, names) VALUES (?, ?, '[]')").bind(
				...ids,
			),
		),
	);
const suspend = (who: Person) =>
	env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(who.id).run();

it("gives the three best averages of the whole diary, and nothing about the visits", async () => {
	const { sam, ana } = await pair();
	await show(ana, true);
	await went(ana, "good", 9);
	await went(ana, "best", 10);
	await went(ana, "best", 9.5);
	await went(ana, "fine", 7);
	await went(ana, "third", 8, { note: "Tell nobody", visitedOn: "2026-12-20" });
	const places = await seen(sam, ana);
	expect(places).toEqual([
		{ overtureId: "best", name: "At best", kind: "Ramen", address: "1 High St", score: 9.8 },
		{ overtureId: "good", name: "At good", kind: "Ramen", address: "1 High St", score: 9 },
		{ overtureId: "third", name: "At third", kind: "Ramen", address: "1 High St", score: 8 },
	]);
	// Sam never chose, so they show to Ana too.
	await went(sam, "mine", 9);
	expect(await names(ana, sam)).toEqual(["mine"]);
});

const at = (overtureId: string, kind: string, exactKind?: unknown) => ({
	place: { name: `At ${overtureId}`, kind, exactKind, address: "1 High St", overtureId },
});
it("says the exact kind of a place, only with the kind it belongs to", async () => {
	const { sam, ana } = await pair();
	await show(ana, true);
	await went(ana, "fudge", 10, at("fudge", "Bakery", "Sweets and desserts"));
	await went(ana, "loaf", 9, at("loaf", "Bakery"));
	// An older version of the app changed the kind, and left the rest.
	await went(ana, "changed", 8, at("changed", "Restaurant", "Sweets and desserts"));
	const place = { address: "1 High St" };
	expect(await seen(sam, ana)).toEqual([
		{
			...place,
			overtureId: "fudge",
			name: "At fudge",
			kind: "Bakery",
			exactKind: "Sweets and desserts",
			score: 10,
		},
		{ ...place, overtureId: "loaf", name: "At loaf", kind: "Bakery", score: 9 },
		{ ...place, overtureId: "changed", name: "At changed", kind: "Restaurant", score: 8 },
	]);
	// The newest visit says what it is now.
	await went(ana, "changed", 8, at("changed", "Bakery", 7));
	const last = (await seen(sam, ana)).at(-1);
	expect(last).toMatchObject({ overtureId: "changed", kind: "Bakery" });
	expect(last).not.toHaveProperty("exactKind");
});

it("leaves out a place added by hand, a hidden score, a deleted visit and a score that isn't one", async () => {
	const { sam, ana } = await pair();
	await show(ana, true);
	await went(ana, "tile", 6);
	await went(ana, undefined, 10);
	await went(ana, 7, 10);
	await went(ana, "text", "10");
	await went(ana, "secret", 10);
	expect(await ana.status("PUT", "/sharing/hidden", { place: "secret", hidden: true })).toBe(204);
	await save(ana, "gone", visit({ score: 10 }));
	await save(ana, "gone", null);
	expect(await names(sam, ana)).toEqual(["tile"]);
	expect(await ana.status("PUT", "/sharing/hidden", { place: "secret", hidden: false })).toBe(204);
	expect(await names(sam, ana)).toEqual(["secret", "tile"]);
});

it("shows them at the table only, not to someone who shares just scores, until they stop", async () => {
	const [ana, sam, tom] = [await withPlace(), await person("Sam"), await person("Tom")];
	expect(await seen(sam, ana)).toEqual([]);
	await shareScores(sam, ana);
	await shareMeals(tom, ana);
	expect(await seen(sam, ana)).toEqual([]);
	expect(await names(tom, ana)).toEqual(["tile"]);
	// One yes to a table isn't enough, whoever says it first.
	expect(await sam.status("PUT", `/sharing/people/${ana.id}/meals`)).toBe(204);
	expect(await seen(sam, ana)).toEqual([]);
	expect(await seen(ana, sam)).toEqual([]);
	expect(await ana.status("PUT", `/sharing/people/${sam.id}/meals`)).toBe(204);
	expect(await names(sam, ana)).toEqual(["tile"]);
	expect(await sam.status("DELETE", `/sharing/people/${ana.id}`)).toBe(204);
	expect(await seen(sam, ana)).toEqual([]);
});

it("isn't for people who are only in a list together", async () => {
	const [ana, sam, tom] = [await withPlace(), await person("Sam"), await person("Tom")];
	const list = await sam.make();
	await join(ana, await sam.link(list));
	await join(tom, await sam.link(list));
	expect(await seen(sam, ana)).toEqual([]);
	expect(await seen(tom, ana)).toEqual([]);
	await shareMeals(sam, ana);
	expect(await names(sam, ana)).toEqual(["tile"]);
	expect(await seen(tom, ana)).toEqual([]);
});

it("isn't for someone who was only asked to join, or who only reads a public list", async () => {
	const [ana, sam, eve] = [await withPlace(), await person("Sam"), await person("Eve")];
	const list = await ana.make("Best ramen", "public");
	await env.DB.batch([
		env.DB.prepare("INSERT INTO list_people (list_id, person_id) VALUES (?, ?)").bind(list, sam.id),
		env.DB.prepare("UPDATE list_people SET shown = 1 WHERE list_id = ?").bind(list),
	]);
	expect(await seen(sam, ana)).toEqual([]);
	expect(await seen(eve, ana)).toEqual([]);
	// The other way round, someone who was only asked shows nothing either.
	const kept = await withPlace("Kit");
	await env.DB.prepare("INSERT INTO list_people (list_id, person_id) VALUES (?, ?)")
		.bind(list, kept.id)
		.run();
	expect(await seen(ana, kept)).toEqual([]);
});

it("isn't for the other guests at a meal", async () => {
	const { sam, ana, tag } = await pair();
	const tom = await withPlace("Tom");
	const agreement = await shareMeals(sam, tom);
	await save(
		sam,
		"dinner",
		visit({ people: ["Ana", "Tom"], sharedWith: [tag, { id: tom.id, name: "Tom", agreement }] }),
	);
	expect(await wereTogether(env.DB, ana.id, tom.id)).toBe(true);
	expect(await seen(ana, tom)).toEqual([]);
	expect(await names(sam, tom)).toEqual(["tile"]);
});

it("stops at a block and a suspension, whichever of the two it is", async () => {
	for (const ends of [
		(one: Person, other: Person) => one.status("PUT", `/blocks/${other.id}`),
		(one: Person, other: Person) => other.status("PUT", `/blocks/${one.id}`),
		(one: Person) => suspend(one),
		(_: Person, other: Person) => suspend(other),
	]) {
		const { sam, ana } = await pair();
		const list = await sam.make();
		await join(ana, await sam.link(list));
		await went(ana, "tile", 9);
		await show(ana, true);
		expect(await names(sam, ana)).toEqual(["tile"]);
		await ends(sam, ana);
		expect(await seen(sam, ana)).toEqual([]);
	}
});

const mine = async (who: Person) => {
	const { topThree, topThreeChosen } = await (
		await who.call("GET", "/me")
	).json<{ topThree: boolean; topThreeChosen: boolean }>();
	return [topThree, topThreeChosen];
};

it("counts as on for whoever never chose, and can be turned off, also while suspended", async () => {
	const { sam, ana } = await pair();
	await went(ana, "tile", 9);
	// An older app asks again at a null, as if nobody saw them yet, so it never gets one.
	expect(await mine(ana)).toEqual([true, false]);
	expect(await names(sam, ana)).toEqual(["tile"]);
	await show(ana, true);
	expect(await mine(ana)).toEqual([true, true]);
	expect(await names(sam, ana)).toEqual(["tile"]);
	await suspend(ana);
	await show(ana, false);
	await env.DB.prepare("DELETE FROM suspensions").run();
	expect(await mine(ana)).toEqual([false, true]);
	expect(await seen(sam, ana)).toEqual([]);
});

it("remembers that someone was told, and never undoes a no", async () => {
	const { sam, ana } = await pair();
	await went(ana, "tile", 9);
	const told = () => ana.status("PUT", "/me/top-three", { told: true });
	expect(await told()).toBe(204);
	expect(await mine(ana)).toEqual([true, true]);
	expect(await names(sam, ana)).toEqual(["tile"]);
	// Another phone of theirs may still show the note after they turned it off here.
	await show(ana, false);
	expect(await told()).toBe(204);
	expect(await mine(ana)).toEqual([false, true]);
	expect(await seen(sam, ana)).toEqual([]);
});

it("answers the same for a stranger, for nobody and for yourself", async () => {
	const [ana, eve] = [await withPlace(), await person("Eve")];
	for (const id of [ana.id, crypto.randomUUID()]) {
		const response = await eve.call("GET", `/people/${id}/top-three`);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.json()).toEqual({ places: [] });
	}
	expect(await seen(ana, ana)).toEqual([]);
	expect((await request("GET", `/people/${ana.id}/top-three`)).status).toBe(401);
	expect((await request("PUT", "/me/top-three", undefined, { shown: true })).status).toBe(401);
	for (const wrong of [{}, { shown: "yes" }, { told: false }, null, []]) {
		expect(await ana.status("PUT", "/me/top-three", wrong)).toBe(400);
	}
});
