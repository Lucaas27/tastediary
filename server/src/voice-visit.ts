import { fieldsOf } from "./ai.ts";
import type { Question } from "./ai.ts";
import { instructions } from "./voice-words.ts";

// What the phone may send to log a visit by voice, how the AI is asked about it, and what of its answer
// is let through. The words may hold orders for the AI, and the AI may follow them. So the answer can
// only ever fill in a form that the same person then checks, and nothing here is saved.

export type Said = { heard: Array<string>; places: Array<string>; today: string };

const longestHeard = 1500;
const mostPlaces = 40;
const longestPlace = 100;

const isOneLine = (value: unknown, longest: number): value is string =>
	typeof value === "string" && value.length <= longest;
/** With a name in it, and not only spaces. */
const isPlace = (value: unknown): value is string =>
	isOneLine(value, longestPlace) && tidy(value) !== "";
const tidy = (words: string) => words.replaceAll(/\s+/g, " ").trim();

/** What was sent, or nothing if anything is wrong with it or is there that shouldn't be. */
export function saidFrom(body: unknown): Said | undefined {
	const {
		heard,
		places,
		today,
		...others
	}: { heard?: unknown; places?: unknown; today?: unknown } = fieldsOf(body);
	if (
		Object.keys(others).length > 0 ||
		!Array.isArray(heard) ||
		heard.length > 2 ||
		!heard.every((words: unknown) => isOneLine(words, longestHeard)) ||
		!Array.isArray(places) ||
		places.length > mostPlaces ||
		!places.every(isPlace) ||
		places.length === 0 ||
		typeof today !== "string" ||
		!isDay(today)
	) {
		return undefined;
	}
	const versions = [...new Set(heard.map(tidy))].filter(Boolean);
	return versions.length > 0 ? { heard: versions, places, today } : undefined;
}

const aDay = 24 * 60 * 60 * 1000;
const dayBefore = (today: string, days: number) =>
	new Date(Date.parse(today) - days * aDay).toISOString().slice(0, 10);
const isDay = (text: string) =>
	/^\d{4}-\d\d-\d\d$/.test(text) &&
	!Number.isNaN(Date.parse(text)) &&
	new Date(text).toISOString().startsWith(text);
const named = (day: string) =>
	`${new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(day))} ${day}`;

const orNull = (type: string) => ({ type: [type, "null"] });
const text = { type: "string" };
const listOf = (items: object) => ({ type: "array", items });
const objectOf = (properties: object) => ({
	type: "object",
	properties,
	required: Object.keys(properties),
	additionalProperties: false,
});
const ratings = ["loved", "ok", "not-again", "unrated"];
const schema = objectOf({
	// The AI says first what it takes the words to be, which makes the rest better. It goes no further.
	heard: text,
	place: orNull("string"),
	day: orNull("string"),
	score: orNull("number"),
	price: orNull("number"),
	people: listOf(text),
	dishes: listOf(objectOf({ name: text, rating: { type: "string", enum: ratings } })),
	note: orNull("string"),
	unsure: listOf(text),
});

/**
 * Enough for someone who talks for the whole minute, about 200 words. The answer says them again in
 * `heard`, at up to 500 tokens, and much of them once more in the note. Only what is used is paid for.
 */
const mostTokens = 1400;
/** Such an answer takes a while. The phone waits three seconds more, and an older app gives up at ten. */
const patience = 15_000;

export function questionAbout({ heard, places, today }: Said): Question {
	const before = Array.from({ length: 7 }, (_, index) => named(dayBefore(today, index + 1)));
	const quoted = heard.map((words) => JSON.stringify(words));
	return {
		instructions,
		words: [
			`Today is ${named(today)}. Days before today: ${before.join(", ")}.`,
			`${places.length === 1 ? "The place is already chosen" : "Places nearby"}: ${places.map(tidy).join(", ")}.`,
			...(quoted.length === 1
				? [`Words heard: ${quoted[0]}`]
				: [
						"Words heard, version by version:",
						...quoted.map((words, index) => `${"AB"[index]}: ${words}`),
					]),
		].join("\n"),
		shape: { name: "visit", schema },
		mostTokens,
		patience,
	};
}

const longestName = 100;
const mostPeople = 20;
const mostDishes = 40;
const longestNote = 1500;
const dearest = 10_000;
const fields = new Set(["place", "day", "score", "price", "people", "note", "dish", "dishes"]);

type Fields = {
	place?: unknown;
	day?: unknown;
	score?: unknown;
	price?: unknown;
	people?: unknown;
	dishes?: unknown;
	note?: unknown;
	unsure?: unknown;
};

/** The visit in the AI's answer, or nothing if it isn't in the shape that was asked for. */
export function visitFrom(answer: unknown, { places, today }: Said) {
	const { place, day, score, price, people, dishes, note, unsure }: Fields = fieldsOf(answer);
	if (
		!isTextOrNull(place) ||
		!isTextOrNull(day) ||
		!isNumberOrNull(score) ||
		!isNumberOrNull(price) ||
		!isTextOrNull(note) ||
		!isTexts(people) ||
		!isTexts(unsure) ||
		!Array.isArray(dishes) ||
		!dishes.every(isDish)
	) {
		return undefined;
	}
	const same = (name: string) => tidy(name).toLowerCase();
	const eaten = dishes
		.map(({ name, rating }) => ({ name: tidy(name), rating: rating === "unrated" ? null : rating }))
		.filter(({ name }) => isName(name))
		.slice(0, mostDishes);
	return {
		// Spelled as the phone sent it, so that the phone finds it again.
		place: (place !== null && places.find((name) => same(name) === same(place))) || null,
		day: day !== null && isDay(day) && day <= today && day >= dayBefore(today, 366) ? day : null,
		score: score !== null && score >= 1 && score <= 10 ? rounded(score, 10) : null,
		price: price !== null && price > 0 && price <= dearest ? rounded(price, 100) : null,
		people: people.map(tidy).filter(isName).slice(0, mostPeople),
		dishes: eaten,
		note: tidy(note ?? "").slice(0, longestNote) || null,
		unsure: [...new Set(unsure.map(tidy))].filter(
			(what) => fields.has(what) || eaten.some(({ name }) => name === what),
		),
	};
}

const rounded = (number: number, parts: number) => Math.round(number * parts) / parts;
const isName = (name: string) => name !== "" && name.length <= longestName;
const isTextOrNull = (value: unknown): value is string | null =>
	value === null || typeof value === "string";
const isNumberOrNull = (value: unknown): value is number | null =>
	value === null || (typeof value === "number" && Number.isFinite(value));
const isTexts = (value: unknown): value is Array<string> =>
	Array.isArray(value) && value.every((one) => typeof one === "string");
function isDish(value: unknown): value is { name: string; rating: string } {
	const { name, rating }: { name?: unknown; rating?: unknown } = fieldsOf(value);
	return typeof name === "string" && typeof rating === "string" && ratings.includes(rating);
}
