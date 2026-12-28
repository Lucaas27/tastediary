import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { forgetSharing } from "../src/sharing.ts";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

// Someone who asked may never learn of a no. So each of these runs twice, after a no and after nothing, and
// compares all that whoever asked can see.

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM people").run();
});

type Sharing = { requests: Array<object>; asked: Array<object>; people: Array<object> };
const sharing = async (who: Person) => (await who.call("GET", "/sharing")).json<Sharing>();
const both = { names: ["Ana"], meals: true };
const codeOf = (who: Person) =>
	env.DB.prepare("SELECT code FROM people WHERE id = ?").bind(who.id).first<string>("code");

/** Sam, who asks, and Ana, who are in a list together. Sam has another one to ask her to. */
async function two() {
	const [sam, ana, bo] = [await person("Sam"), await person("Ana"), await person("Bo")];
	const shared = await sam.make("Shared");
	for (const who of [ana, bo]) {
		await join(who, await sam.link(shared));
	}
	const list = await sam.make("New");
	// In an order of their own, or it would hang on their random IDs.
	await env.DB.batch([
		env.DB.prepare("UPDATE lists SET created_at = created_at - 60 WHERE id = ?").bind(shared),
		...[bo, ana, sam].map(({ id }, place) =>
			env.DB.prepare("UPDATE list_people SET joined_at = joined_at - ? WHERE person_id = ?").bind(
				place * 60,
				id,
			),
		),
	]);
	return { sam, ana, bo, shared, list };
}
type Two = Awaited<ReturnType<typeof two>>;

const put = ({ sam, ana }: Two, more: object = {}) =>
	sam.call("PUT", `/sharing/requests/${ana.id}`, { ...both, ...more });
const post = async ({ sam, ana }: Two, more: object = {}) =>
	sam.call("POST", "/sharing/codes", { ...both, code: await codeOf(ana), ...more });
const link = ({ sam }: Two, more: object = {}) =>
	sam.call("POST", "/sharing/links", { ...both, ...more });
const ways = {
	"a request": (all: Two) => put(all),
	"a request from a visit": (all: Two) => put(all, { invite: "visit" }),
	"a request for a list": (all: Two) => put(all, { list: all.list, invite: "list" }),
	"a code": (all: Two) => post(all),
	"a code from a visit": (all: Two) => post(all, { invite: "code-visit" }),
	"a code for a list": (all: Two) => post(all, { list: all.list }),
	"a link from a visit": (all: Two) => link(all, { invite: "link-visit" }),
};
type Way = keyof typeof ways;
const takeBack = ({ sam }: Two) => sam.call("DELETE", "/sharing/links");
/** Everything that has a time gets older, and the daily check runs. */
async function pass(days: number) {
	await env.DB.batch([
		env.DB.prepare(
			"UPDATE sharing_requests SET created_at = created_at - ?1, declined_at = declined_at - ?1",
		).bind(days * 86_400),
		env.DB.prepare("UPDATE sharing_links SET expires_at = expires_at - ?").bind(days * 86_400),
		...forgetSharing(env.DB),
	]);
	return undefined;
}
const kept = () => env.DB.prepare("SELECT count(*) AS n FROM sharing_requests").first("n");
const anaAsks = ({ sam, ana }: Two) =>
	ana.call("PUT", `/sharing/requests/${sam.id}`, { names: ["Sam"], meals: true });

/** What can happen after the second ask. Each gives what Sam hears, if he does it. */
const later: Record<string, Array<(all: Two) => Promise<Response | undefined>>> = {
	nothing: [],
	"a request again": [ways["a request"], ways["a request for a list"]],
	"a code again": [ways["a code for a list"]],
	"another take back": [takeBack, ways["a request for a list"], takeBack, ways["a code"]],
	"40 days": [() => pass(40), ways["a request"], takeBack, ways["a request"]],
	"40 days, and then a request from Ana": [() => pass(40), anaAsks],
	"a request from Ana": [anaAsks],
	"a request from Ana after a take back": [takeBack, anaAsks],
	"a request from Ana by code": [
		async ({ sam, ana }) =>
			ana.call("POST", "/sharing/codes", { names: [], meals: true, code: await codeOf(sam) }),
	],
	"a no to a request from Ana": [
		anaAsks,
		({ sam, ana }) => sam.call("DELETE", `/sharing/requests/${ana.id}`),
	],
	"a block that ends": [
		({ sam, ana }) => ana.call("PUT", `/blocks/${sam.id}`),
		({ sam, ana }) => ana.call("DELETE", `/blocks/${sam.id}`),
		ways["a code"],
	],
	"the end of the list": [({ sam, list }) => sam.call("DELETE", `/lists/${list}`)],
};

const aMinuteOn = () =>
	env.DB.prepare("UPDATE sharing_requests SET created_at = created_at - 60").run();

/** Makes invites until no more can wait, and counts those after the first 17, which come in one go. */
async function fill(all: Two) {
	await env.DB.prepare(
		`INSERT INTO sharing_links (code_hash, person_id, expires_at)
		WITH RECURSIVE many (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM many WHERE n < 17)
		SELECT hex(randomblob(16)), ?, unixepoch() + 86400 FROM many`,
	)
		.bind(all.sam.id)
		.run();
	let left = 0;
	while ((await link(all)).ok) {
		left += 1;
	}
	return left;
}

/** Everything that Sam can see, step by step, with each random thing by what it is. */
async function seenBySam(
	saysNo: boolean,
	first: Way,
	second: Way,
	steps: Array<(all: Two) => Promise<Response | undefined>>,
	{ isFull = false, isKept = false } = {},
) {
	const all = await two();
	const { sam, ana, bo, shared, list } = all;
	const seen: Array<string> = [];
	const note = async (answer?: Response) => {
		if (answer) {
			seen.push(
				`${answer.status} ${await answer.text()} ${JSON.stringify([...answer.headers].map(String).toSorted((a, b) => a.localeCompare(b)))}`,
			);
		}
		for (const path of ["/sharing", "/lists"]) {
			seen.push(await (await sam.call("GET", path)).text());
		}
	};
	await note(await ways[first](all));
	if (saysNo) {
		await ana.status("DELETE", `/sharing/requests/${sam.id}`);
	}
	await note();
	if (!isKept) {
		await note(await takeBack(all));
	}
	// Somebody else is asked in between, so that a request that kept its old place would show.
	await aMinuteOn();
	await sam.call("PUT", `/sharing/requests/${bo.id}`, both);
	await aMinuteOn();
	if (isFull) {
		await fill(all);
		await note();
	}
	await note(await ways[second](all));
	for (const step of steps) {
		const answer = await step(all);
		await note(step === anaAsks ? undefined : answer);
	}
	const left = await fill(all);
	return [...seen, `${left} more`].map((text) =>
		Object.entries({ sam: sam.id, ana: ana.id, bo: bo.id, shared, list })
			.reduce((plain, [name, id]) => plain.replaceAll(id, name), text)
			.replaceAll(/"agreement":"[^"]+"/g, '"agreement":"key"')
			.replaceAll(/"code":"[^"]+"/g, '"code":"any"'),
	);
}

const names = Object.keys(ways).filter((name): name is Way => name in ways);
/** Enough to start from. The others differ only in what the list and the visit already show here. */
const firsts: Array<Way> = [
	"a request from a visit",
	"a request for a list",
	"a code for a list",
	"a link from a visit",
];
const pairs = firsts.flatMap((first) => names.map((second) => ({ first, second })));
it.each(pairs)(
	"shows the same after a no as after nothing: $first, and then $second",
	async ({ first, second }) => {
		for (const isKept of [false, true]) {
			const runs = [
				...Object.entries(later).map(([what, steps]) => ({ what, steps, isFull: false })),
				{ what: "no more can wait", steps: [], isFull: true },
			];
			for (const { what, steps, isFull } of runs) {
				const see = (saysNo: boolean) =>
					seenBySam(saysNo, first, second, steps, { isFull, isKept });
				const label = `${isKept ? "not taken back" : "taken back"}, ${what}`;
				expect(await see(true), label).toEqual(await see(false));
			}
		}
	},
);

it("asks nobody again who said no, however often it is taken back", async () => {
	const all = await two();
	const { sam, ana } = all;
	await ways["a request for a list"](all);
	expect((await sharing(ana)).requests).toHaveLength(1);
	await ana.status("DELETE", `/sharing/requests/${sam.id}`);
	const before = await sharing(ana);
	expect(before.requests).toEqual([]);
	const listsBefore = await ana.read();
	for (const way of Object.values(ways)) {
		await takeBack(all);
		expect((await way(all)).status).toBeLessThan(300);
		expect(await sharing(ana)).toEqual(before);
		expect(await ana.read()).toEqual(listsBefore);
		const yes = { names: [], meals: true, list: true };
		expect(await ana.status("POST", `/sharing/requests/${sam.id}/yes`, yes)).toBe(404);
	}
	expect((await sharing(sam)).people).toEqual([]);
	// The 30 days are from the no, not from the last time that he asked.
	await pass(29);
	await takeBack(all);
	await put(all);
	expect((await sharing(ana)).requests).toEqual([]);
	await pass(2);
	expect((await sharing(ana)).requests).toEqual([]);
	expect((await sharing(sam)).asked).toHaveLength(1);
	await takeBack(all);
	await put(all);
	expect((await sharing(ana)).requests).toHaveLength(1);
});

it("lets whoever said no change their mind by asking, with the newest request", async () => {
	const all = await two();
	const { sam, ana } = all;
	await put(all, { invite: "old", names: ["Old"] });
	await ana.status("DELETE", `/sharing/requests/${sam.id}`);
	await takeBack(all);
	await put(all, { invite: "new", names: ["New"] });
	expect((await anaAsks(all)).status).toBe(204);
	for (const who of [sam, ana]) {
		expect(await sharing(who)).toMatchObject({ requests: [], asked: [], people: [{}] });
	}
	expect((await sharing(sam)).people).toMatchObject([{ names: ["New"], invite: "new" }]);
});

it("needs a new yes from someone who took their request back", async () => {
	const all = await two();
	const { sam, ana } = all;
	await put(all);
	await ana.status("DELETE", `/sharing/requests/${sam.id}`);
	await takeBack(all);
	await anaAsks(all);
	expect(await sharing(sam)).toMatchObject({ requests: [{ id: ana.id }], people: [] });
});

it("forgets a no after 30 days once its request was taken back", async () => {
	const all = await two();
	await put(all);
	await all.ana.status("DELETE", `/sharing/requests/${all.sam.id}`);
	await takeBack(all);
	await pass(29);
	expect(await kept()).toBe(1);
	await pass(2);
	expect(await kept()).toBe(0);
});
