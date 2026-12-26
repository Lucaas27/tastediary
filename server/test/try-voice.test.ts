import { expect, it } from "vite-plus/test";
import { grade } from "../try-voice/grade.ts";
import type { Form } from "../try-voice/grade.ts";

// The real AI is only asked by hand, with `npm run try-voice`. This checks how that is marked.

const wanted: Form = {
	place: "Bao",
	day: null,
	score: 8,
	price: null,
	people: ["Ana"],
	dishes: [{ name: "pork bun|bao bun", rating: "loved" }],
	note: null,
};
const got: Form = { ...wanted, dishes: [{ name: "Pork buns", rating: "loved" }] };

it.each<[string, Partial<Form>, number, boolean]>([
	["what was said", {}, 0, true],
	["today for no day", { day: "2026-12-26" }, 0, true],
	["one thing missing", { score: null }, 1, true],
	["two things missing", { score: null, people: [] }, 2, false],
	["a price nobody said", { price: 12 }, 1, false],
	["a person nobody said", { people: ["Ana", "Tom"] }, 1, false],
	["another dish", { dishes: [{ name: "ramen", rating: "loved" }] }, 1, true],
	["the wrong rating", { dishes: [{ name: "bao bun", rating: null }] }, 1, true],
	["a note nobody said", { note: "Go early" }, 1, true],
])("marks %s", (_, wrong, fixes, passed) => {
	const mark = grade({ ...got, ...wrong }, wanted, "2026-12-26");
	expect([mark.fixes.length, mark.passed]).toEqual([fixes, passed]);
});
