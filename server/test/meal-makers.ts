import { expect } from "vite-plus/test";
import { person } from "./people.ts";
import type { Person } from "./people.ts";

export type Tag = { id: string; name: string; agreement: string };

/** Makes these two share meals, and gives the key that a tag needs. */
export async function shareMeals(one: Person, other: Person) {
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
export const visit = (more: object = {}) => ({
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
export const save = async (who: Person, id: string, body: object | null) =>
	expect(
		await who.status("POST", "/diary/changes", {
			changes: [{ id, kind: "visit", changedAt: (time += 1), body }],
		}),
	).toBe(204);

/** Sam and Ana, who share meals, and the tag that Sam gives her. */
export async function pair() {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const agreement = await shareMeals(sam, ana);
	const tag: Tag = { id: ana.id, name: "Ana", agreement };
	return { sam, ana, tag };
}
