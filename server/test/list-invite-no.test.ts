import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

// Whoever invites someone to a list may never learn of a no. So each history runs twice, after a no and after
// nothing, and compares all that the others can see. And whoever said no gets nothing from the list.

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 7, 0xff, 0xd9]);
const visit = (id: string, lists: Array<string>, changedAt = 1) => ({
	id,
	kind: "visit",
	changedAt,
	body: { score: 8, photos: ["p.jpg"], lists },
});
const want = (id: string, lists: Array<string>) => ({
	id,
	kind: "want",
	changedAt: 1,
	body: { lists },
});
const send = async (who: Person, ...changes: Array<unknown>) =>
	expect(await who.status("POST", "/diary/changes", { changes })).toBe(204);

/** Sam's list, which Kit is in. Ana and Zed share another one with him, and only Ana is asked to this one. */
async function start(audience: string) {
	const [sam, kit] = [await person("Sam"), await person("Kit")];
	const [ana, zed] = [await person("Ana"), await person("Zed")];
	const known = await sam.make("Known");
	for (const who of [kit, ana, zed]) {
		await join(who, await sam.link(known));
	}
	const list = await sam.make("New", audience);
	await join(kit, await sam.link(list));
	// In an order of their own, or it would hang on their random IDs.
	const late = [zed, ana, kit, sam].map(({ id }, place) =>
		env.DB.prepare("UPDATE list_people SET joined_at = joined_at - ? WHERE person_id = ?").bind(
			place * 60,
			id,
		),
	);
	await env.DB.batch([
		...late,
		env.DB.prepare("UPDATE lists SET created_at = created_at - 60 WHERE id = ?").bind(known),
	]);
	await send(sam, visit("a", [list]), want("w", [list]));
	expect(await sam.status("PUT", "/diary/visits/a/photos/p.jpg", jpeg)).toBeLessThan(300);
	return { sam, kit, ana, zed, known, list };
}
type All = Awaited<ReturnType<typeof start>>;
type Step = (all: All) => Promise<Response>;

const place = ({ list }: All, who: Person) => `/lists/${list}/people/${who.id}`;
const entry = (all: All) => `${place(all, all.sam)}/entries/a`;
const ask: Step = (all) => all.sam.call("PUT", place(all, all.ana));
const takeBack: Step = (all) => all.sam.call("DELETE", place(all, all.ana));
const no = (all: All) => all.ana.status("DELETE", place(all, all.ana));
const change =
	(audience: string): Step =>
	({ sam, list }) =>
		sam.call("PUT", `/lists/${list}`, { name: "New", audience });
const byLink: Step = async ({ sam, ana, list }) =>
	ana.call("POST", "/invitations/join", { code: await sam.link(list) });
/** Until nobody else fits. */
const fill: Step = async ({ sam, list }) => {
	for (let added = 0; added < 7; added += 1) {
		const other = await person(`P${added}`);
		await env.DB.prepare("INSERT INTO list_people (list_id, person_id, joined_at) VALUES (?, ?, ?)")
			.bind(list, other.id, added + 1)
			.run();
	}
	return sam.call("GET", "/lists");
};
const askZed: Step = (all) => all.sam.call("PUT", place(all, all.zed));

const later: Record<string, Array<Step>> = {
	nothing: [],
	"inviting again": [ask, ask],
	"taking it back": [takeBack, takeBack],
	"taking it back and inviting again, twice": [takeBack, ask, takeBack, ask],
	"a full list": [fill, askZed, ask, takeBack, askZed, ask],
	"a link when the list is full": [fill, byLink],
	"a link": [byLink],
	"Only me, and shared again": [change("me"), ask, change("people"), ask],
	"public, and not": [change("public"), change("people")],
	"Kit leaving": [(all) => all.kit.call("DELETE", place(all, all.kit))],
	"removing Kit": [(all) => all.sam.call("DELETE", place(all, all.kit))],
	"unused links": [
		({ sam, list }) => sam.call("POST", `/lists/${list}/links`),
		takeBack,
		({ sam, list }) => sam.call("DELETE", `/lists/${list}/links`),
	],
	"a request for the list too": [
		({ sam, ana, list }) =>
			sam.call("PUT", `/sharing/requests/${ana.id}`, { names: [], meals: true, list }),
		({ sam, ana }) =>
			ana.call("POST", `/sharing/requests/${sam.id}/yes`, { names: [], meals: true, list: true }),
	],
	"leaving the list they share": [
		({ ana, known }) => ana.call("DELETE", `/lists/${known}/people/${ana.id}`),
		ask,
		takeBack,
		ask,
	],
	"a block that ends": [
		({ sam, ana }) => ana.call("PUT", `/blocks/${sam.id}`),
		({ sam, ana }) => ana.call("DELETE", `/blocks/${sam.id}`),
		ask,
	],
	"a suspension that ends": [
		async ({ sam, ana }) => {
			await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(ana.id).run();
			return sam.call("GET", "/lists");
		},
		async ({ sam }) => {
			await env.DB.prepare("DELETE FROM suspensions").run();
			return sam.call("GET", "/lists");
		},
	],
	"deleting the list": [({ sam, list }) => sam.call("DELETE", `/lists/${list}`)],
};

/** Everything that anyone but Ana can see, step by step, with each random thing by what it is. */
async function seenByOthers(saysNo: boolean, audience: string, steps: Array<Step>) {
	const all = await start(audience);
	const { sam, kit, ana, zed, known, list } = all;
	const seen: Array<string> = [];
	const note = async (answer?: Response) => {
		if (answer) {
			seen.push(`${answer.status} ${await answer.text()}`);
		}
		for (const who of [sam, kit, zed]) {
			for (const path of ["/lists", `/lists/${list}/entries`, `/public/lists/${list}`]) {
				const response = await who.call("GET", path);
				seen.push(`${response.status} ${await response.text()}`);
			}
		}
	};
	if (audience === "public") {
		// Anyone may say something there, whether they were asked to join or not.
		const words = { words: "Looks good" };
		expect(await ana.status("PUT", `${entry(all)}/comments/said-${all.list}`, words)).toBe(204);
		expect(await ana.status("PUT", `${entry(all)}/reactions/yum`)).toBe(204);
	}
	await note(await ask(all));
	if (saysNo) {
		expect(await no(all)).toBe(204);
		expect(await no(all)).toBe(404);
	}
	await note();
	for (const step of steps) {
		await note(await step(all));
	}
	const names = { sam: sam.id, kit: kit.id, ana: ana.id, zed: zed.id, known, list };
	return seen.map((text) =>
		Object.entries(names)
			.reduce((plain, [name, id]) => plain.replaceAll(id, name), text)
			.replaceAll(/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/g, "someone")
			.replaceAll(/"(code|photo)":"[^"]+"/g, '"$1":"any"')
			.replaceAll(/"(at|asOf|now|addedAt)":\d+/g, '"$1":0'),
	);
}

it.each(
	["people", "public"].flatMap((audience) =>
		Object.keys(later).map((what) => ({ audience, what })),
	),
)("shows a no to nobody: $audience, then $what", async ({ audience, what }) => {
	const steps = later[what] ?? [];
	expect(await seenByOthers(true, audience, steps)).toEqual(
		await seenByOthers(false, audience, steps),
	);
});

it("gives whoever said no the same answers as someone who was never asked", async () => {
	for (const audience of ["people", "me", "public"]) {
		const all = await start("people");
		const { sam, kit, ana, zed, list } = all;
		await ask(all);
		await no(all);
		expect(await change(audience)(all)).toMatchObject({ status: 204 });
		const tries: Array<[string, string, unknown?]> = [
			["GET", `/lists/${list}/entries`],
			["GET", `/public/lists/${list}`],
			["POST", `/lists/${list}/join`, {}],
			["POST", `/lists/${list}/join`, { shown: true }],
			["PUT", `/lists/${list}/seen`, { at: 1 }],
			["PUT", `/lists/${list}/shown`, { shown: true }],
			["PUT", `/lists/${list}`, { name: "Mine", audience: "public" }],
			["POST", `/lists/${list}/links`],
			["DELETE", `/lists/${list}/links`],
			["PUT", place(all, kit)],
			["DELETE", place(all, kit)],
			["GET", `${place(all, sam)}/visits/a/photos/p.jpg`],
			["PUT", `${entry(all)}/reactions/yum`],
			["DELETE", `${entry(all)}/reactions/yum`],
			["PUT", `${entry(all)}/comments/LIST-NAME`, { words: "Hello" }],
			["DELETE", `/lists/${list}/comments/LIST-NAME`],
			["PUT", `${place(all, sam)}/entries/w/interested`],
			["DELETE", entry(all)],
			["DELETE", `/lists/${list}`],
		];
		const heard = async (who: Person) => {
			await send(who, visit("mine", [list]), want("mine-too", [list]));
			const answers: Array<string> = [];
			for (const [method, path, body] of tries) {
				const response = await who.call(
					method,
					path.replace("LIST", list).replace("NAME", who.id.slice(0, 8)),
					body,
				);
				answers.push(`${method} ${path} ${response.status} ${await response.text()}`);
			}
			return answers.map((text) =>
				text
					.replaceAll(who.id, "me")
					.replaceAll(who.id.slice(0, 8), "me")
					.replaceAll(/"(at|asOf|now|addedAt)":\d+/g, '"$1":0')
					.replaceAll(/"joinedIn":"[^"]+"/g, ""),
			);
		};
		expect(await heard(ana)).toEqual(await heard(zed));
		expect(await ana.read()).toMatchObject({ lists: [{ id: all.known }], invitations: [] });
		const theirs = "SELECT count(*) AS n FROM list_entries WHERE list_id = ? AND person_id = ?";
		expect(await env.DB.prepare(theirs).bind(list, ana.id).first("n")).toBe(0);
	}
});

it("doesn't make people know each other by an invitation that got a no", async () => {
	const all = await start("people");
	const { sam, kit, ana, known, list } = all;
	await ask(all);
	await no(all);
	expect(await sam.status("DELETE", `/lists/${known}`)).toBe(204);
	for (const other of [sam, kit]) {
		expect(await ana.status("GET", `/people/${other.id}/photo`)).toBe(404);
		expect(await other.status("PUT", `/sharing/requests/${ana.id}`, { names: [] })).toBe(404);
		const seen = await ana.call("GET", `/people/${other.id}/top-three`);
		expect(await seen.json()).toEqual(
			await (await ana.call("GET", "/people/nobody/top-three")).json(),
		);
	}
	// Kit never hears of it, as of any invitation.
	const people = (await kit.read()).lists.find(({ id }) => id === list)?.people;
	expect(people?.map(({ id }) => id).toSorted()).toEqual([sam.id, kit.id].toSorted());
});

it("asks someone who said no again only once it was taken back", async () => {
	const all = await start("people");
	const invitations = async () => (await all.ana.read()).invitations.length;
	await ask(all);
	expect(await invitations()).toBe(1);
	await no(all);
	await ask(all);
	expect(await invitations()).toBe(0);
	await takeBack(all);
	expect(await invitations()).toBe(0);
	await ask(all);
	expect(await invitations()).toBe(1);
	expect(await all.ana.status("POST", `/lists/${all.list}/join`, {})).toBe(204);
	expect(await all.ana.status("GET", `/lists/${all.list}/entries`)).toBe(200);
});

it("lets someone who said no in by a link, and forgets the no", async () => {
	const all = await start("people");
	const kept = () =>
		env.DB.prepare("SELECT count(*) AS n FROM list_refusals WHERE list_id = ?")
			.bind(all.list)
			.first("n");
	await ask(all);
	await no(all);
	expect(await kept()).toBe(1);
	expect((await byLink(all)).status).toBe(200);
	expect(await kept()).toBe(0);
	// Leaving isn't a no: they are gone from the list, for its owner too.
	expect(await no(all)).toBe(204);
	expect(await kept()).toBe(0);
	const { lists } = await all.sam.read();
	const people = lists.find(({ id }) => id === all.list)?.people.map(({ id }) => id);
	expect(people).toEqual([all.sam.id, all.kit.id]);
});
