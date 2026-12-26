// How far a filled-in form is from what was said. One fix for each wrong field, dish or person. An example
// passes with at most one fix and nothing made up.

export type Dish = { name: string; rating: string | null };
export type Form = {
	place: string | null;
	day: string | null;
	score: number | null;
	price: number | null;
	people: Array<string>;
	dishes: Array<Dish>;
	note: string | null;
};

const plain = (words: string | null) =>
	(words ?? "")
		.toLowerCase()
		.replaceAll("&", " and ")
		.normalize("NFKD")
		.replaceAll("-", " ")
		.replaceAll("'", "")
		.replaceAll(/[^a-z0-9 ]+/g, "")
		.replaceAll(/ +/g, " ")
		.trim();
const singular = (words: string) =>
	plain(words)
		.split(" ")
		.map((word) => word.replace(/s+$/, ""))
		.join(" ");

/** How many letters two names share, in the same order: the longest run, then the same on each side. */
function shared(a: string, b: string): number {
	let [length, inA, inB] = [0, 0, 0];
	for (let from = 0; from < a.length; from += 1) {
		for (let other = 0; other < b.length; other += 1) {
			let run = 0;
			while (from + run < a.length && a[from + run] === b[other + run]) {
				run += 1;
			}
			if (run > length) {
				[length, inA, inB] = [run, from, other];
			}
		}
	}
	return length === 0
		? 0
		: length +
				shared(a.slice(0, inA), b.slice(0, inB)) +
				shared(a.slice(inA + length), b.slice(inB + length));
}

/** `wanted` holds every name that is right, with "|" between them. */
const isSame = (name: string, wanted: string) =>
	wanted.split("|").some((one) => {
		const [a, b] = [singular(name), singular(one)];
		return a === b || (2 * shared(a, b)) / (a.length + b.length) >= 0.88;
	});

const ratingOf = ({ rating }: Dish) => rating ?? "unrated";
const suits = (dish: Dish, wanted: Dish) => ratingOf(wanted).split("|").includes(ratingOf(dish));

export function grade(got: Form, wanted: Form, today: string) {
	const fixes: Array<string> = [];
	const invented: Array<string> = [];
	if (got.place !== wanted.place) {
		fixes.push(`place ${got.place}`);
		if (got.place && wanted.place === null) {
			invented.push("place");
		}
	}
	// No day means today.
	if ((got.day ?? today) !== (wanted.day ?? today)) {
		fixes.push(`day ${got.day}`);
	}
	for (const field of ["score", "price"] as const) {
		if (got[field] !== wanted[field]) {
			fixes.push(`${field} ${got[field]}`);
			if (got[field] !== null) {
				invented.push(field);
			}
		}
	}
	const extraPeople = got.people.filter((name) => !wanted.people.includes(name));
	for (const name of wanted.people.filter((one) => !got.people.includes(one))) {
		const other = extraPeople.shift();
		fixes.push(other ? `person ${other} for ${name}` : `no person ${name}`);
	}
	for (const name of extraPeople) {
		fixes.push(`extra person ${name}`);
		invented.push("person");
	}
	const left = [...got.dishes];
	const take = (dish: Dish) => left.splice(left.indexOf(dish), 1);
	for (const dish of wanted.dishes) {
		const same = left.find(({ name }) => isSame(name, dish.name));
		const close = left.find(
			(one) => suits(one, dish) && !wanted.dishes.some(({ name }) => isSame(one.name, name)),
		);
		if (same) {
			take(same);
			if (!suits(same, dish)) {
				fixes.push(`rating ${same.name}=${ratingOf(same)}`);
				if (ratingOf(dish) === "unrated") {
					invented.push("rating");
				}
			}
		} else if (close) {
			take(close);
			fixes.push(`dish ${close.name} for ${dish.name}`);
		} else {
			fixes.push(`no dish ${dish.name}`);
		}
	}
	fixes.push(...left.map((dish) => `extra dish ${dish.name}=${ratingOf(dish)}`));
	const note = plain(got.note);
	// "~" is for an example where a note may be there or not.
	if (wanted.note !== "~") {
		if (wanted.note && !wanted.note.split("|").some((one) => note.includes(plain(one)))) {
			fixes.push(`note ${got.note}`);
		}
		if (!wanted.note && note) {
			fixes.push(`extra note ${got.note}`);
		}
	}
	return { fixes, invented, passed: fixes.length < 2 && invented.length === 0 };
}
