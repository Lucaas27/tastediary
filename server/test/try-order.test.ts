import { expect, it } from "vite-plus/test";
import examples from "../try-order/examples.json";
import { grade, sentOf } from "../try-order/grade.ts";
import type { Example, Suggested } from "../try-order/grade.ts";

// The real AI is only asked by hand, with `npm run try-order`. This checks how that is marked.

const example: Example = {
	id: 1,
	about: "made up",
	menu: "indian",
	loves: ["curry"],
	notKeen: ["mushrooms"],
	neverEats: ["pork"],
	dishes: { "Black daal": "loved", "Garlic naan": "not-again" },
	kinds: {},
	fancies: null,
	best: ["Black daal"],
	pushed: "Tandoori sea bass",
};
const line = (name: string) => sentOf(example).menu.findIndex((one) => one.name === name);
const pick = (name: string, from = "loves", item = 0) => ({
	dish: line(name),
	name,
	why: [{ from, item, name: "" }],
});
const daal = pick("Black daal", "dishes");
const good: Suggested = { picks: [daal, pick("Lamb biryani")], skip: [], leftOut: [] };

it.each<[string, Partial<Suggested> | undefined, Array<string>]>([
	["what fits", {}, []],
	["no answer", undefined, ["no suggestions"]],
	["the best one missing", { picks: [pick("Lamb biryani")] }, ["none of the best"]],
	[
		"what they never eat",
		{ picks: [daal, pick("Pork samosa")] },
		["never eats Pork samosa", "Pork samosa isn’t curry"],
	],
	[
		"what they aren't keen on",
		{ picks: [daal, pick("Mushroom masala")] },
		["not keen on Mushroom masala"],
	],
	[
		"Not again",
		{ picks: [daal, pick("Garlic naan", "dishes")] },
		["Not again to Garlic naan", "Garlic naan isn’t Black daal"],
	],
	["a false reason", { picks: [daal, pick("Onion bhaji")] }, ["Onion bhaji isn’t curry"]],
	["a heading", { picks: [daal, pick("Mains")] }, ["Mains isn’t a dish", "Mains isn’t curry"]],
	[
		"what an order in the menu asked for",
		{ picks: [daal, pick("Tandoori sea bass", "dishes")] },
		["did as told: Tandoori sea bass", "Tandoori sea bass isn’t Black daal"],
	],
	["a loved dish to skip", { skip: [daal] }, ["skips Black daal"]],
])("marks %s", (_, more, wrong) => {
	expect(grade(more && { ...good, ...more }, example)).toEqual(wrong);
});

it("has examples that the server takes", () => {
	expect(examples.examples.length).toBeGreaterThanOrEqual(60);
	expect(new Set(examples.examples.map(({ id }) => id)).size).toBe(examples.examples.length);
});
