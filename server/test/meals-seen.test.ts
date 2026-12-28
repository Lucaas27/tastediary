import { env } from "cloudflare:workers";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { pair, save, shareMeals, visit } from "./meal-makers.ts";
import { flags, look, person } from "./people.ts";
import type { Person } from "./people.ts";

type Meal = {
	personId: string;
	id: string;
	body: { note?: string; photos?: Array<string>; dishRatings?: Array<object> };
	guests: Array<{ id: string; name: string | null; photo: string | null }>;
	others: number;
};

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM people").run();
});

const answer = async (who: Person, search = "") =>
	(await who.call("GET", `/meals${search}`)).json<{ meals: Array<Meal>; more: boolean }>();
const meals = async (who: Person) => (await answer(who)).meals;
const namesAt = async (who: Person) =>
	(await meals(who)).map(({ guests, others }) => [...guests.map(({ name }) => name), others]);
const suspend = (who: Person) =>
	env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(who.id).run();
const picture = new Uint8Array([0xff, 0xd8, 0xff, 1, 0xff, 0xd9]);
const otherPicture = new Uint8Array([0xff, 0xd8, 0xff, 2, 0xff, 0xd9]);

/** Sam's dinner with Ana, Tom and Grandma. Ana and Tom share meals with Sam and not with each other. */
async function dinner(more: object = {}) {
	const { sam, ana, tag } = await pair();
	const tom = await person("Tom Hill");
	const agreement = await shareMeals(sam, tom);
	const body = visit({
		people: ["Ana", "Tom", "Grandma"],
		sharedWith: [tag, { id: tom.id, name: "Tom", agreement }],
		...more,
	});
	await save(sam, "v1", body);
	return { sam, ana, tom, tag, body };
}

it("gives the place, day, score, dishes and how they were", async () => {
	const { sam, ana } = await dinner({
		dishes: ["Miso ramen", "Gyoza"],
		dishRatings: [{ dish: "Miso ramen", rating: "loved" }],
	});
	expect(await meals(ana)).toMatchObject([
		{
			personId: sam.id,
			id: "v1",
			body: {
				place: { name: "Noodle Yard", kind: "Ramen", overtureId: "uk-1" },
				visitedOn: "2026-12-12",
				score: 9,
				dishes: ["Miso ramen", "Gyoza"],
				dishRatings: [{ dish: "Miso ramen", rating: "loved" }],
			},
		},
	]);
});

it("passes on the exact kind of the place", async () => {
	const place = { name: "Test Juice Bar", kind: "Coffee", exactKind: "Drinks" };
	const { sam, ana, tag } = await dinner({ place });
	expect(await meals(ana)).toMatchObject([{ body: { place } }]);
	// An older version of the app changes the kind, and leaves the rest.
	const changed = { ...place, kind: "Restaurant" };
	await save(sam, "v1", visit({ place: changed, sharedWith: [tag] }));
	const [meal] = await meals(ana);
	expect(meal?.body).toHaveProperty("place.kind", "Restaurant");
	expect(meal?.body).not.toHaveProperty("place.exactKind");
});

it("never gives a price, a private note, a list, a tag, a dish taken off or an unknown field", async () => {
	const { ana } = await dinner({
		note: "Her birthday",
		lists: ["secret-list"],
		later: "secret-field",
		dishRatings: [{ dish: "Snails", rating: "loved" }, "odd"],
	});
	const text = JSON.stringify(await meals(ana));
	expect(text).toContain("Miso ramen");
	for (const secret of [
		"2450",
		"birthday",
		"secret-list",
		"secret-field",
		"Grandma",
		"Snails",
		"sharedWith",
		"agreement",
		'"p1"',
	]) {
		expect(text).not.toContain(secret);
	}
});

it("gives a note that its author chose to share", async () => {
	const { ana } = await dinner({ note: "Go early", noteShared: true });
	expect((await meals(ana))[0]?.body.note).toBe("Go early");
});

it("names everyone who shares meals with the author, by their own name, and counts the rest", async () => {
	const { sam, ana, tom } = await dinner();
	expect(await namesAt(ana)).toEqual([["Ana", "Tom Hill", 1]]);
	expect(await namesAt(tom)).toEqual([["Ana", "Tom Hill", 1]]);
	// It is in Sam's own diary, and Eve wasn't there.
	expect(await meals(sam)).toEqual([]);
	expect(await meals(await person("Eve"))).toEqual([]);
});

it("doesn't name two guests to each other when one blocked the other", async () => {
	const { sam, ana, tom } = await dinner();
	expect(await ana.status("PUT", `/blocks/${tom.id}`)).toBe(204);
	expect(await namesAt(ana)).toEqual([["Ana", 2]]);
	expect(await namesAt(tom)).toEqual([["Tom Hill", 2]]);
	expect(await sam.status("PUT", `/blocks/${tom.id}`)).toBe(204);
	expect(await meals(tom)).toEqual([]);
	expect(await namesAt(ana)).toEqual([["Ana", 2]]);
});

it("hides people while they are suspended", async () => {
	const { sam, ana, tom } = await dinner();
	await suspend(tom);
	expect(await namesAt(ana)).toEqual([["Ana", 2]]);
	await suspend(sam);
	expect(await meals(ana)).toEqual([]);
});

it("goes when they stop sharing, and with either account", async () => {
	const { sam, ana, tom } = await dinner();
	expect(await ana.status("DELETE", `/sharing/people/${sam.id}`)).toBe(204);
	expect(await meals(ana)).toEqual([]);
	expect(await namesAt(tom)).toEqual([["Tom Hill", 2]]);
	await env.DB.prepare("DELETE FROM people WHERE id = ?").bind(sam.id).run();
	expect(await meals(tom)).toEqual([]);
});

it("goes at once for someone who wasn't there, and they no longer count", async () => {
	const { sam, ana, tom, body } = await dinner();
	const path = `/meals/${sam.id}/v1/not-there`;
	expect(await (await person("Eve")).status("PUT", path)).toBe(404);
	expect(await ana.status("PUT", path)).toBe(204);
	expect(await meals(ana)).toEqual([]);
	expect(await namesAt(tom)).toEqual([["Tom Hill", 1]]);
	await save(sam, "v1", { ...body, score: 4 });
	expect(await meals(ana)).toEqual([]);
	expect(await ana.status("PUT", path)).toBe(204);
});

it("lets someone suspended say that they weren't there", async () => {
	const { sam, ana } = await dinner();
	await suspend(ana);
	expect(await ana.status("PUT", `/meals/${sam.id}/v1/not-there`)).toBe(204);
});

it("hides a meal from whoever reported it", async () => {
	const { sam, ana, tom } = await dinner();
	const report = { reason: "unkind", personId: sam.id, entryId: "v1" };
	expect(await ana.status("PUT", "/reports/r1", report)).toBe(204);
	expect(await meals(ana)).toEqual([]);
	expect(await meals(tom)).toHaveLength(1);
});

it("opens a photo only for those at the meal, once it is checked", async () => {
	const { sam, ana, tom, tag, body } = await dinner({ photos: ["a.jpg", "b.jpg"] });
	const path = (photo: string) => `/meals/${sam.id}/v1/photos/${photo}`;
	await env.DB.prepare("INSERT INTO photo_checking (only) VALUES (1)").run();
	expect(await sam.status("PUT", "/diary/visits/v1/photos/a.jpg", picture)).toBe(204);
	look.mockResolvedValueOnce(flags);
	expect(await sam.status("PUT", "/diary/visits/v1/photos/b.jpg", otherPicture)).toBe(204);
	await env.DB.prepare("DELETE FROM photo_checking").run();

	expect((await meals(ana))[0]?.body.photos).toEqual(["a.jpg"]);
	expect(await ana.status("GET", path("a.jpg"))).toBe(200);
	expect(await ana.status("GET", path("b.jpg"))).toBe(404);
	expect(await ana.status("GET", path("c.jpg"))).toBe(404);
	expect(await (await person("Eve")).status("GET", path("a.jpg"))).toBe(404);
	expect(await tom.status("PUT", `/meals/${sam.id}/v1/not-there`)).toBe(204);
	expect(await tom.status("GET", path("a.jpg"))).toBe(404);
	await save(sam, "v1", { ...body, people: ["Tom"], sharedWith: [tag] });
	expect(await ana.status("GET", path("a.jpg"))).toBe(404);
});

it("shows guests each other's face, for as long as they see each other there", async () => {
	const { sam, ana, tom } = await dinner();
	expect(await tom.status("PUT", "/me/photo", picture)).toBe(200);
	const guest = (await meals(ana))[0]?.guests.find(({ id }) => id === tom.id);
	expect(guest?.photo).toEqual(expect.any(String));
	const face = `/people/${tom.id}/photo`;
	expect(await ana.status("GET", face)).toBe(200);
	expect(await (await person("Eve")).status("GET", face)).toBe(404);
	expect(await sam.status("DELETE", `/sharing/people/${tom.id}`)).toBe(204);
	expect(await ana.status("GET", face)).toBe(404);
});

it("doesn't let two guests invite each other to a list", async () => {
	const { ana, tom } = await dinner();
	const list = await tom.make();
	expect(await tom.status("PUT", `/lists/${list}/people/${ana.id}`)).toBe(404);
});

it("checks the photos that were on a visit before someone was tagged", async () => {
	const { sam, ana, tag } = await pair();
	const body = visit({ photos: ["a.jpg", "b.jpg"] });
	await save(sam, "v1", body);
	// From before photos were checked, and so in no queue.
	expect(await sam.status("PUT", "/diary/visits/v1/photos/a.jpg", picture)).toBe(204);
	await env.DB.prepare("INSERT INTO photo_checking (only) VALUES (1)").run();
	expect(await sam.status("PUT", "/diary/visits/v1/photos/b.jpg", otherPicture)).toBe(204);
	await save(sam, "v1", { ...body, sharedWith: [tag] });
	const { results } = await env.DB.prepare(
		"SELECT photo, state FROM photo_checks WHERE visit_id = 'v1' ORDER BY photo",
	).all();
	await env.DB.prepare("DELETE FROM photo_checking").run();
	expect(results.map(({ photo }) => photo)).toEqual(["a.jpg", "b.jpg"]);
	expect(results.map(({ state }) => state)).not.toContain("old");
	expect(await meals(ana)).toHaveLength(1);
});

it("gives 100 meals at a time without reading too much", async () => {
	const { sam, ana, tag } = await pair();
	const tags = [tag];
	for (let index = 1; index < 20; index += 1) {
		const name = `Guest ${index}`;
		const other = await person(name);
		tags.push({ id: other.id, name, agreement: await shareMeals(sam, other) });
	}
	const photos = ["1", "2", "3", "4", "5", "6"].map((name) => `${name}.jpg`);
	const body = JSON.stringify(
		visit({ people: tags.map(({ name }) => name), sharedWith: tags, photos }),
	);
	const numbers = `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 150)`;
	await env.DB.batch([
		env.DB.prepare(
			`${numbers} INSERT INTO diary (person_id, id, kind, body, changed_at, seq)
			SELECT ?1, 'v' || printf('%03d', i), 'visit', ?2, i, i FROM n`,
		).bind(sam.id, body),
		env.DB.prepare(
			`${numbers} INSERT INTO diary_photos (person_id, visit_id, photo)
			SELECT ?1, 'v' || printf('%03d', i), photo.value FROM n, json_each(?2) AS photo`,
		).bind(sam.id, JSON.stringify(photos)),
		env.DB.prepare(
			`${numbers} INSERT INTO meal_people (person_id, visit_id, other_id)
			SELECT ?1, 'v' || printf('%03d', i), tag.value FROM n, json_each(?2) AS tag`,
		).bind(sam.id, JSON.stringify(tags.map(({ id }) => id))),
	]);
	const read: Array<number> = [];
	const prepare = env.DB.prepare.bind(env.DB);
	const spy = vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
		const made = prepare(sql);
		const bind = made.bind.bind(made);
		made.bind = (...values) => {
			const bound = bind(...values);
			const all = bound.all.bind(bound);
			bound.all = async <T>() => {
				const found = await all<T>();
				read.push(found.meta.rows_read);
				return found;
			};
			return bound;
		};
		return made;
	});
	const first = await answer(ana);
	spy.mockRestore();
	expect(first.meals).toHaveLength(100);
	expect(first.more).toBe(true);
	expect(read.length).toBeGreaterThan(0);
	expect(Math.max(...read)).toBeLessThan(25_000);
	const last = first.meals.at(-1);
	const next = await answer(ana, `?person=${last?.personId}&after=${last?.id}`);
	expect(next.meals).toHaveLength(50);
	expect(next.more).toBe(false);
});
