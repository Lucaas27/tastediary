import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

// Which of someone's invites got the yes. Their phone shares a visit by it, so it must never be another's.

type Sharing = {
	people: Array<{ id: string; invite?: string; agreement: string | null }>;
	requests: Array<object>;
	asked: Array<object>;
};

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM people").run();
});

const sharing = async (who: Person) => (await who.call("GET", "/sharing")).json<Sharing>();
/** Which invite of `who` each person said yes to, by their ID. */
const invites = async (who: Person) =>
	Object.fromEntries((await sharing(who)).people.map(({ id, invite }) => [id, invite]));
const codeOf = async (who: Person) =>
	(await env.DB.prepare("SELECT code FROM people WHERE id = ?")
		.bind(who.id)
		.first<string>("code"))!;
const both = { names: ["Ana"], meals: true };
const link = async (who: Person, invite?: unknown, more: object = {}) =>
	(await who.call("POST", "/sharing/links", { ...both, invite, ...more })).json<{ code: string }>();
const accept = (who: Person, { code }: { code: string }, more: object = {}) =>
	who.status("POST", "/sharing/join", { ...both, code, ...more });
const byCode = async (who: Person, other: Person, invite?: unknown, more: object = {}) =>
	who.status("POST", "/sharing/codes", { ...both, code: await codeOf(other), invite, ...more });
const ask = (who: Person, other: Person, invite?: unknown, more: object = {}) =>
	who.status("PUT", `/sharing/requests/${other.id}`, { ...both, invite, ...more });
const yes = (who: Person, other: Person, more: object = {}) =>
	who.status("POST", `/sharing/requests/${other.id}/yes`, { ...both, ...more });
const meals = (who: Person, to: Person, invite?: string) =>
	who.status("PUT", `/sharing/people/${to.id}/meals`, invite && { invite });
const three = async () => [await person("Sam"), await person("Ana"), await person("Ana")] as const;
const inOneList = async (sam: Person, other: Person) =>
	join(other, await sam.link(await sam.make()));

it("says which link each person used, to its sender only", async () => {
	const [sam, ana, other] = await three();
	const [first, second] = [await link(sam, "first"), await link(sam, "second")];
	expect(await accept(other, second)).toBe(200);
	expect(await invites(sam)).toEqual({ [other.id]: "second" });
	expect(await accept(ana, first)).toBe(200);
	expect(await invites(sam)).toEqual({ [ana.id]: "first", [other.id]: "second" });
	for (const who of [ana, other]) {
		expect(JSON.stringify(await sharing(who))).not.toMatch(/first|second|invite/);
	}
});

it("says it of a request, by code or from a list, and only after a yes", async () => {
	const [sam, ana, other] = await three();
	await inOneList(sam, other);
	expect(await byCode(sam, ana, "code")).toBe(204);
	expect(await ask(sam, other, "list")).toBe(204);
	for (const who of [sam, ana, other]) {
		expect(JSON.stringify(await sharing(who))).not.toMatch(/"code"[^:]|"list"[^:]|invite/);
	}
	expect(await yes(ana, sam)).toBe(204);
	expect(await yes(other, sam)).toBe(204);
	expect(await invites(sam)).toEqual({ [ana.id]: "code", [other.id]: "list" });
	expect(await invites(ana)).toEqual({ [sam.id]: undefined });
});

it("says nothing of an invite when it was its sender who said yes", async () => {
	const [sam, ana] = await three();
	await link(sam, "mine");
	expect(await byCode(ana, sam, "hers")).toBe(204);
	expect(await yes(sam, ana, { invite: "mine" })).toBe(204);
	expect(await invites(sam)).toEqual({ [ana.id]: undefined });
	expect(await invites(ana)).toEqual({ [sam.id]: "hers" });
});

it("gives each their own when both asked", async () => {
	const [sam, ana] = await three();
	await byCode(sam, ana, "his");
	await byCode(ana, sam, "hers");
	expect(await invites(sam)).toEqual({ [ana.id]: "his" });
	expect(await invites(ana)).toEqual({ [sam.id]: "hers" });
});

it("keeps the first of two requests to one person, and one is enough", async () => {
	const [sam, ana, other] = await three();
	await inOneList(sam, other);
	await byCode(sam, ana, "first");
	await byCode(sam, ana, "again");
	await yes(ana, sam);
	// The first came from an app that sent none.
	await ask(sam, other);
	expect(await ask(sam, other, "later")).toBe(204);
	await yes(other, sam);
	expect(await invites(sam)).toEqual({ [ana.id]: "first", [other.id]: "later" });
});

it("answers a second request the same after a no", async () => {
	const [sam, ana, other] = await three();
	for (const who of [ana, other]) {
		await inOneList(sam, who);
		await ask(sam, who);
	}
	await ana.status("DELETE", `/sharing/requests/${sam.id}`);
	for (const invite of ["later", "again"]) {
		expect(await ask(sam, ana, invite)).toBe(await ask(sam, other, invite));
	}
	expect(await yes(ana, sam)).toBe(404);
});

it("forgets one that was taken back, or whose people blocked or stopped", async () => {
	const [sam, ana, other] = await three();
	await byCode(sam, ana, "first");
	expect(await sam.status("DELETE", "/sharing/links")).toBe(204);
	expect(await yes(ana, sam)).toBe(404);
	await accept(ana, await link(sam, "second"));
	expect(await sam.status("DELETE", `/sharing/people/${ana.id}`)).toBe(204);
	await accept(ana, await link(sam));
	expect(await invites(sam)).toEqual({ [ana.id]: undefined });

	await byCode(sam, other, "third");
	expect(await other.status("PUT", `/blocks/${sam.id}`)).toBe(204);
	expect(await yes(other, sam)).toBe(404);
	expect(await invites(sam)).toEqual({ [ana.id]: undefined });
});

it("works for two who shared only scores", async () => {
	const [sam, ana, other] = await three();
	for (const who of [ana, other]) {
		await accept(who, await link(sam, "old", { meals: false }), { meals: false });
	}
	expect(await accept(ana, await link(sam, "link"))).toBe(200);
	expect(await meals(sam, other, "asked")).toBe(204);
	expect(await invites(sam)).toEqual({ [ana.id]: "link", [other.id]: undefined });
	expect(await meals(other, sam)).toBe(204);
	expect(await invites(sam)).toEqual({ [ana.id]: "link", [other.id]: "asked" });
	expect(await invites(other)).toEqual({ [sam.id]: undefined });
});

it("changes nothing for someone at the table already, whatever was sent", async () => {
	const [sam, ana] = await three();
	await inOneList(sam, ana);
	await accept(ana, await link(sam, "first"));
	await byCode(sam, ana, "code");
	await ask(sam, ana, "request");
	await sam.status("PUT", `/sharing/people/${ana.id}/meals`, { invite: "meals" });
	await accept(ana, await link(sam, "second"));
	expect(await invites(sam)).toEqual({ [ana.id]: "first" });
});

it("treats an ID it can't use as none, the same for each code", async () => {
	const [sam, ana] = await three();
	for (const invite of [42, "", "x".repeat(65), "a b", { a: 1 }]) {
		expect(await byCode(sam, ana, invite)).toBe(204);
	}
	await yes(ana, sam);
	expect(await invites(sam)).toEqual({ [ana.id]: undefined });
});

it("keeps the list of a request when asking again without one", async () => {
	const [sam, ana] = await three();
	await inOneList(sam, ana);
	const list = await sam.make("New");
	await ask(sam, ana, undefined, { list });
	expect(await ask(sam, ana, "later")).toBe(204);
	expect((await sharing(sam)).asked).toMatchObject([{ id: ana.id, list }]);
});

type Again = { list?: "same" | "other"; invite?: string };
type Before = Again & { byCode?: boolean; isFull?: boolean };

/**
 * Asks Ana, who then says no or nothing, and asks her again. Gives all that whoever asked can see of it,
 * with each random ID by what it is of.
 */
async function askTwice(saysNo: boolean, before: Before, again: Again) {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await inOneList(sam, ana);
	const lists = { same: await sam.make("Same"), other: await sam.make("Other") };
	const plain = (text: string) =>
		[
			[sam.id, "sam"],
			[ana.id, "ana"],
			[lists.same, "same"],
			[lists.other, "other"],
		].reduce((all, [id, name]) => all.replaceAll(id, name), text);
	const body = ({ list, invite }: Again) => ({ ...both, invite, list: list && lists[list] });
	const path = `/sharing/requests/${ana.id}`;
	expect(
		before.byCode
			? await byCode(sam, ana, before.invite, body(before))
			: await sam.status("PUT", path, body(before)),
	).toBe(204);
	if (saysNo) {
		expect(await ana.status("DELETE", `/sharing/requests/${sam.id}`)).toBe(204);
		// A while ago, so that a new start of the 30 days would show.
		await env.DB.prepare(
			"UPDATE sharing_requests SET declined_at = declined_at - 86400 WHERE person_id = ?",
		)
			.bind(sam.id)
			.run();
	}
	if (before.isFull) {
		while ("code" in (await link(sam))) {
			// Until no more can wait.
		}
	}
	const row = () =>
		env.DB.prepare(
			"SELECT created_at, declined_at, withdrawn FROM sharing_requests WHERE person_id = ?",
		)
			.bind(sam.id)
			.first();
	const [rowBefore, anaBefore] = [await row(), await sharing(ana)];
	const response = await sam.call("PUT", path, body(again));
	const seen = {
		status: response.status,
		body: await response.text(),
		headers: [...response.headers].toSorted(([a], [b]) => a.localeCompare(b)),
		sharing: plain(JSON.stringify(await sharing(sam))),
		next: Object.keys(await link(sam)),
	};
	expect(await row()).toEqual(rowBefore);
	if (saysNo) {
		expect(await sharing(ana)).toEqual(anaBefore);
		expect(anaBefore.requests).toEqual([]);
		expect(await yes(ana, sam, { list: true })).toBe(404);
	}
	return seen;
}

const invitesSent = [
	{},
	{ invite: "first" },
	{ again: "second" },
	{ invite: "first", again: "second" },
];
it.each(
	[{}, { list: "same" as const }, { byCode: true }, { isFull: true }].flatMap((before) =>
		([undefined, "same", "other"] as const).flatMap((list) =>
			invitesSent.map(({ invite, again }) => ({
				before: { ...before, invite },
				again: { list, invite: again },
			})),
		),
	),
)("answers $again after $before the same whether or not it got a no", async ({ before, again }) => {
	expect(await askTwice(true, before, again)).toEqual(await askTwice(false, before, again));
});
