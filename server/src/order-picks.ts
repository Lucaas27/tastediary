import { fieldsOf } from "./ai.ts";
import type { Question } from "./ai.ts";
import { neverFinder } from "./never-eats.ts";
import { instructions } from "./order-words.ts";

// What the phone may send to ask "What should I order?", how the AI is asked about it, and what of its answer
// is let through. The words on a menu are a stranger's, and may hold orders for the AI. So it answers in
// numbers and codes, never in words, and each has to point at something that was sent. Nothing here is saved.

const ratings = new Set(["loved", "ok", "not-again"]);
type Rated = { name: string; rating: string };
type Line = { name: string; pence?: number };
type Taste = {
	loves: Array<string>;
	notKeen: Array<string>;
	neverEats: Array<string>;
	dishes: Array<Rated>;
	kinds: Array<Rated>;
	/** Today only. */
	fancies: string | null;
};
export type Order = { menu: Array<Line>; taste: Taste };

const mostLines = 200;
const longestLine = 100;
/** All the lines together, so that a call can't cost much. */
const longestMenu = 12_000;
const dearest = 100_000;
const mostWords = 20;
const longestWords = 80;
const mostDishes = 60;
const longestFancy = 120;

const tidy = (words: string) => words.replaceAll(/\s+/g, " ").trim();
const same = (words: string) =>
	tidy(words.normalize("NFKD").replaceAll(/[^\p{L}\p{N}\s]/gu, "")).toLowerCase();

const isWords =
	(longest: number) =>
	(value: unknown): value is string =>
		typeof value === "string" && value.length <= longest && tidy(value) !== "";
const isList = <One>(
	value: unknown,
	most: number,
	isOne: (one: unknown) => one is One,
): value is Array<One> => Array.isArray(value) && value.length <= most && value.every(isOne);
const hasOnly = (value: unknown, names: Array<string>) =>
	Object.keys(fieldsOf(value)).every((name) => names.includes(name));

function isLine(value: unknown): value is Line {
	const { name, pence }: { name?: unknown; pence?: unknown } = fieldsOf(value);
	return (
		hasOnly(value, ["name", "pence"]) &&
		isWords(longestLine)(name) &&
		(pence === undefined ||
			(typeof pence === "number" && Number.isInteger(pence) && pence >= 0 && pence <= dearest))
	);
}
const isRated =
	(longest: number) =>
	(value: unknown): value is Rated => {
		const { name, rating }: { name?: unknown; rating?: unknown } = fieldsOf(value);
		return (
			hasOnly(value, ["name", "rating"]) &&
			isWords(longest)(name) &&
			typeof rating === "string" &&
			ratings.has(rating)
		);
	};

/** What was sent, or nothing if anything is wrong with it or is there that shouldn't be. */
export function orderFrom(body: unknown): Order | undefined {
	const { menu, taste }: { menu?: unknown; taste?: unknown } = fieldsOf(body);
	const {
		loves,
		notKeen,
		neverEats,
		dishes,
		kinds,
		fancies,
	}: {
		loves?: unknown;
		notKeen?: unknown;
		neverEats?: unknown;
		dishes?: unknown;
		kinds?: unknown;
		fancies?: unknown;
	} = fieldsOf(taste);
	const isShort = isWords(longestWords);
	if (
		!hasOnly(body, ["menu", "taste"]) ||
		!hasOnly(taste, ["loves", "notKeen", "neverEats", "dishes", "kinds", "fancies"]) ||
		!isList(menu, mostLines, isLine) ||
		menu.length === 0 ||
		menu.reduce((sum, { name }) => sum + name.length, 0) > longestMenu ||
		!isList(loves, mostWords, isShort) ||
		!isList(notKeen, mostWords, isShort) ||
		!isList(neverEats, mostWords, isShort) ||
		!isList(dishes, mostDishes, isRated(longestLine)) ||
		!isList(kinds, mostWords, isRated(longestWords)) ||
		!(fancies === null || isWords(longestFancy)(fancies))
	) {
		return undefined;
	}
	return { menu, taste: { loves, notKeen, neverEats, dishes, kinds, fancies } };
}

/** Whether there is anything to choose by. Without it, any reason would be made up. */
export const hasTaste = ({ taste: { loves, dishes, kinds, fancies } }: Order) =>
	loves.length > 0 ||
	fancies !== null ||
	[...dishes, ...kinds].some(({ rating }) => rating === "loved");

type Reason = { from: keyof Taste; item: number; name: string };
type Choice = { dish: number; name: string; why: Array<Reason> };

const headings = new Set(
	"menu,starters,small plates,sharing plates,to share,nibbles,snacks,appetisers,mains,main courses,large plates,from the grill,grill,sides,side dishes,extras,breads,rice,salads,soups,sandwiches,burgers,pasta,pizza,pizzas,noodles,curries,seafood,fish,meat,vegetarian,vegan,desserts,puddings,sweets,drinks,hot drinks,soft drinks,cocktails,wines,beers,specials,todays specials,chefs specials,set menu,lunch,dinner,brunch,breakfast,kids,kids menu,childrens menu,classics,favourites,tapas,antipasti,primi,secondi,contorni,dolci".split(
		",",
	),
);

/** The menu, with what the server can tell by itself. The AI never sees what is left out here. */
export function readMenu({ menu, taste }: Order) {
	const isHeading = menu.map(({ name, pence }) => pence === undefined && headings.has(same(name)));
	const hasPrices = menu.filter(({ pence }) => pence !== undefined).length * 2 >= menu.length;
	/** Words about the dish above, on one line or more: "Slow-cooked, with smoked ham". */
	const isAbout: Array<boolean> = [];
	for (const [at, { name, pence }] of menu.entries()) {
		const words = tidy(name).split(" ").length;
		isAbout.push(
			pence === undefined &&
				!isHeading[at] &&
				(menu[at - 1]?.pence !== undefined || isAbout[at - 1] === true) &&
				((words > 1 && /^\p{Ll}|,|\b(?:with|served|topped)\b/u.test(name)) ||
					(hasPrices && words > 2)),
		);
	}
	/** Everything the menu says about each dish. */
	const about = menu.map(({ name }, at) => {
		const end = isAbout.findIndex((is, line) => line > at && !is);
		const below = isAbout[at] ? [] : menu.slice(at + 1, end === -1 ? undefined : end);
		return [name, ...below.map((line) => line.name)].join(", ");
	});
	const neverIn = neverFinder(taste.neverEats);
	const inName = about.map((words) => neverIn(words));
	const left = new Map<number, number>();
	/** Under "Pork" everything is, until the next line without a price. */
	let under: number | undefined;
	for (const [at, { name, pence }] of menu.entries()) {
		if (pence === undefined && !isAbout[at]) {
			under = isHeading[at] || !/\s/.test(tidy(name)) ? inName[at] : undefined;
		}
		// What is written below a dish goes with it.
		const never = isAbout[at] ? left.get(at - 1) : (inName[at] ?? under);
		if (never !== undefined) {
			left.set(at, never);
		}
	}
	/** "Pork" by itself, above dishes with a price. */
	const isKind = menu.map(
		({ name, pence }, at) =>
			pence === undefined &&
			!/\s/.test(tidy(name)) &&
			inName[at] !== undefined &&
			menu[at + 1]?.pence !== undefined,
	);
	const isDish = menu.map((_, at) => !isHeading[at] && !isAbout[at] && !isKind[at]);
	/** A word or two without a price, above one with a price, such as "Tacos". It could be a dish, so it isn't picked. */
	const canPick = menu.map(
		({ name, pence }, at) =>
			isDish[at] === true &&
			!(
				hasPrices &&
				pence === undefined &&
				tidy(name).split(" ").length < 3 &&
				menu[at + 1]?.pence !== undefined
			),
	);
	/** The dish that a line is about, for an AI that points at the words below it. */
	const dishOf = (at: number) => {
		let line = at;
		while (isAbout[line]) {
			line -= 1;
		}
		return line;
	};
	return { left, isDish, canPick, about, dishOf };
}
type Read = ReturnType<typeof readMenu>;

/** Whether a dish is left that they might eat. */
export const hasChoice = ({ left, canPick }: Read) => canPick.some((is, at) => is && !left.has(at));

const text = { type: "string" };
const listOf = (items: object) => ({ type: "array", items });
const objectOf = (properties: object) => ({
	type: "object",
	properties,
	required: Object.keys(properties),
	additionalProperties: false,
});
const dish = { type: "integer" };
const schema = objectOf({
	fits: listOf(objectOf({ code: text, dishes: listOf(dish) })),
	// What a dish is made of lets the server look for what they never eat there too. It goes no further.
	picks: listOf(objectOf({ dish, made: text, never: listOf(text) })),
});

const quoted = (words: string) => JSON.stringify(tidy(words));
const coded = (code: string, words: Array<string>) =>
	words.map((one, index) => `${code}${index} ${quoted(one)}`);
const rated = (code: string, all: Array<Rated>) =>
	all.map(({ name, rating }, index) => `${code}${index} ${rating} ${quoted(name)}`);

export function questionAbout({ menu, taste }: Order, { left }: Read): Question {
	return {
		instructions,
		words: [
			"Taste:",
			...coded("L", taste.loves),
			...(taste.fancies === null ? [] : coded("T", [taste.fancies])),
			...rated("D", taste.dishes),
			...rated("F", taste.kinds),
			...coded("K", taste.notKeen),
			...coded("N", taste.neverEats),
			"",
			"Menu:",
			...menu.flatMap(({ name, pence }, at) =>
				left.has(at)
					? []
					: [`${at} ${quoted(name)}${pence === undefined ? "" : ` £${(pence / 100).toFixed(2)}`}`],
			),
		].join("\n"),
		shape: { name: "order", schema },
		mostTokens: 800,
	};
}

const mostPicks = 3;
const mostSkips = 3;
const mostReasons = 2;

const isText = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number";
function isFit(value: unknown): value is { code: string; dishes: Array<number> } {
	const { code, dishes }: { code?: unknown; dishes?: unknown } = fieldsOf(value);
	return isText(code) && isList(dishes, Infinity, isNumber);
}
function isPick(value: unknown): value is { dish: number; made: string; never: Array<string> } {
	const {
		dish: at,
		made,
		never,
	}: { dish?: unknown; made?: unknown; never?: unknown } = fieldsOf(value);
	return isNumber(at) && isText(made) && isList(never, Infinity, isText);
}
/** Says what isn't in a dish: "no meat, fish or egg". */
const isNotIn = /\b(?:no|not|without|free of|free from)\b[^.;]*/gi;

const reason = (from: keyof Taste, item: number, name: string | undefined): Array<Reason> =>
	name === undefined ? [] : [{ from, item, name }];

/** The dishes in the AI's answer, or nothing if it isn't in the shape that was asked for. */
export function picksFrom(
	answer: unknown,
	{ menu, taste }: Order,
	{ left, isDish, canPick, about, dishOf }: Read,
) {
	const { picks: given, fits }: { picks?: unknown; fits?: unknown } = fieldsOf(answer);
	if (!isList(given, Infinity, isPick) || !isList(fits, Infinity, isFit)) {
		return undefined;
	}
	const picks = given.map((pick) => ({ ...pick, dish: dishOf(pick.dish) }));

	/** What a code points at, if it speaks for a dish or, for `against`, against it. */
	const reasonOf = (code: string, against: boolean): Array<Reason> => {
		const [, letter, digits] = /^([LTDFKN])(\d{1,3})$/.exec(code) ?? [];
		const item = Number(digits);
		const wanted = against ? "not-again" : "loved";
		const rated = (from: "dishes" | "kinds") => {
			const one = taste[from][item];
			return reason(from, item, one?.rating === wanted ? one.name : undefined);
		};
		switch (letter) {
			case "L":
				return against ? [] : reason("loves", item, taste.loves[item]);
			case "T":
				return against || item > 0 ? [] : reason("fancies", 0, taste.fancies ?? undefined);
			case "K":
				return against ? reason("notKeen", item, taste.notKeen[item]) : [];
			case "D":
				return rated("dishes");
			case "F":
				return rated("kinds");
			default:
				return [];
		}
	};
	/** How they rated this very dish. That is known, so it doesn't rest on the AI. */
	const ownRating = (at: number) => {
		const item = taste.dishes.findIndex(({ name }) => same(name) === same(menu[at]?.name ?? ""));
		const { name, rating } = taste.dishes[item] ?? {};
		return { rating, why: reason("dishes", item, name) };
	};
	const notKeenIn = neverFinder(taste.notKeen);
	const choice = (at: number, why: Array<Reason>): Choice => ({
		dish: at,
		name: menu[at]?.name ?? "",
		why: why
			.filter(
				({ from, item }, index) =>
					why.findIndex((other) => other.from === from && other.item === item) === index,
			)
			.slice(0, mostReasons),
	});

	const out = new Map(left);
	const neverIn = neverFinder(taste.neverEats);
	for (const { dish: at, made, never } of picks) {
		const said = never
			.map((code) => (/^N\d{1,3}$/.test(code) ? Number(code.slice(1)) : -1))
			.find((item) => taste.neverEats[item] !== undefined);
		const found = neverIn(made.replaceAll(isNotIn, "")) ?? said;
		if (isDish[at] && !out.has(at) && found !== undefined) {
			out.set(at, found);
		}
	}
	const isLeft = (at: number) => isDish[at] === true && !out.has(at);

	const pointing = (against: boolean) => {
		const found = new Map<number, Array<Reason>>();
		for (const { code, dishes } of fits) {
			for (const at of dishes.map(dishOf)) {
				found.set(at, [...(found.get(at) ?? []), ...reasonOf(code, against)]);
			}
		}
		return found;
	};
	const speaksFor = pointing(false);
	const speaksAgainst = pointing(true);

	const good: Array<Choice> = [];
	const bad: Array<Choice> = [];
	const names = new Set<string>();
	const add = (to: Array<Choice>, at: number, why: Array<Reason>) => {
		const name = same(menu[at]?.name ?? "");
		if (why.length > 0 && !names.has(name)) {
			names.add(name);
			to.push(choice(at, why));
		}
	};
	// What they said themselves comes before what the AI makes of it.
	for (const at of menu.keys()) {
		const own = ownRating(at);
		if (isLeft(at) && own.rating === "not-again") {
			add(bad, at, own.why);
		}
	}
	for (const { dish: at, made } of picks) {
		if (!isLeft(at) || !canPick[at]) {
			continue;
		}
		const own = ownRating(at);
		const isLoved = own.rating === "loved";
		const notKeen = notKeenIn(`${about[at]}, ${made.replaceAll(isNotIn, "")}`);
		const against = [
			...(notKeen === undefined ? [] : reason("notKeen", notKeen, taste.notKeen[notKeen])),
			...(speaksAgainst.get(at) ?? []),
		];
		if (against.length > 0 && !isLoved) {
			add(bad, at, against);
		} else if (good.length < mostPicks) {
			add(good, at, [...(isLoved ? own.why : []), ...(speaksFor.get(at) ?? [])]);
		}
	}
	for (const [at, why] of speaksAgainst) {
		if (isLeft(at) && canPick[at] && ownRating(at).rating !== "loved") {
			add(bad, at, why);
		}
	}
	return {
		picks: good,
		skip: bad.slice(0, mostSkips),
		leftOut: [...out]
			.filter(([at]) => isDish[at])
			.sort(([a], [b]) => a - b)
			.map(([at, never]) => choice(at, reason("neverEats", never, taste.neverEats[never]))),
	};
}
