import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { forgetSharing } from "../src/sharing.ts";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Sharing = {
	people: Array<{ id: string; names: Array<string>; agreement: string | null }>;
	requests: Array<{ id: string; code: string; photo: string | null; list?: object }>;
	asked: Array<{ id: string; list?: string }>;
	links: number;
	linked: Array<{ id: string; names: Array<string> }>;
};

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM people").run();
});

const sharing = async (who: Person) => (await who.call("GET", "/sharing")).json<Sharing>();
const codeOf = async (who: Person) =>
	(await env.DB.prepare("SELECT code FROM people WHERE id = ?")
		.bind(who.id)
		.first<string>("code"))!;
/** Everything that whoever asks could tell two answers apart by. */
const tryCode = async (who: Person, code: unknown, more: object = {}) => {
	const response = await who.call("POST", "/sharing/codes", {
		code,
		names: ["Ana"],
		meals: true,
		...more,
	});
	return {
		status: response.status,
		body: await response.text(),
		headers: [...response.headers].toSorted(([a], [b]) => a.localeCompare(b)),
	};
};
const yes = (who: Person, other: Person, more: object = {}) =>
	who.call("POST", `/sharing/requests/${other.id}/yes`, { names: [], meals: true, ...more });
const invite = async (who: Person, list?: unknown) => {
	const response = await who.call("POST", "/sharing/links", { names: [], meals: true, list });
	return response.json<{ code: string; list?: boolean; error?: string }>();
};
const look = async (code: string) =>
	(await request("POST", "/sharing/look", undefined, { code })).json<object>();
const accept = async (who: Person, code: string, more: object = {}) =>
	(
		await who.call("POST", "/sharing/join", { code, names: [], meals: true, ...more })
	).json<object>();
const membersOf = async (who: Person, list: string) =>
	(await who.read()).lists.find(({ id }) => id === list)?.people.filter(({ joined }) => joined)
		.length;
const suspend = (who: Person) =>
	env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(who.id).run();

it("takes a request to whoever has the code, however it is typed", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const code = await codeOf(ana);
	const typed = ` ${code.slice(0, 4).toLowerCase()} - ${code.slice(4)}`;
	expect((await tryCode(sam, typed)).status).toBe(204);
	const { requests } = await sharing(ana);
	expect(requests).toMatchObject([{ id: sam.id, name: "Sam", meals: true }]);
	expect((await yes(ana, sam)).status).toBe(204);
	expect((await sharing(sam)).people).toMatchObject([
		{ id: ana.id, names: ["Ana"], agreement: expect.any(String) },
	]);
});

it("answers the same to every code, and shows whoever asks the same afterwards", async () => {
	const sam = await person("Sam");
	const others = {
		right: await person("Ana"),
		blockedMe: await person("Bo"),
		blockedByMe: await person("Cy"),
		suspended: await person("Di"),
		saidNo: await person("Flo"),
		atTable: await person("Eve"),
	};
	expect(await others.blockedMe.status("PUT", `/blocks/${sam.id}`)).toBe(204);
	expect(await sam.status("PUT", `/blocks/${others.blockedByMe.id}`)).toBe(204);
	await suspend(others.suspended);
	await accept(others.atTable, (await invite(sam)).code);
	await tryCode(sam, await codeOf(others.saidNo));
	await others.saidNo.status("DELETE", `/sharing/requests/${sam.id}`);

	const before = await sharing(sam);
	const codes = [
		"2222-2222",
		"nothing like a code",
		42,
		await codeOf(sam),
		...(await Promise.all(Object.values(others).map(codeOf))),
	];
	const answers = [];
	for (const code of codes.slice(0, 9)) {
		answers.push(JSON.stringify(await tryCode(sam, code)));
		expect(await sharing(sam)).toEqual(before);
	}
	expect(new Set(answers).size).toBe(1);
	expect(answers[0]).toContain('"status":204,"body":""');

	for (const who of [others.blockedMe, others.blockedByMe, others.saidNo]) {
		expect((await sharing(who)).requests).toEqual([]);
	}
	expect((await sharing(others.right)).requests).toHaveLength(1);
});

it("doesn't say by how many invites are left that a code was right", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await tryCode(sam, await codeOf(ana));
	for (let made = 0; made < 20; made += 1) {
		expect((await invite(sam)).code).toEqual(expect.any(String));
	}
	expect((await invite(sam)).error).toBe("too_many_invites");
});

it("takes ten codes a day, right or wrong, and forgets the count", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	for (let tried = 0; tried < 10; tried += 1) {
		expect((await tryCode(sam, `2222-222${tried}`)).status).toBe(204);
	}
	const right = await tryCode(sam, await codeOf(ana));
	expect(right).toMatchObject({ status: 429, body: '{"error":"too_many_codes"}' });
	expect(await tryCode(sam, "2222-2222")).toEqual(right);
	expect((await sharing(ana)).requests).toEqual([]);

	await env.DB.prepare("UPDATE code_tries SET day = day - 1").run();
	expect((await tryCode(sam, await codeOf(ana))).status).toBe(204);
	await env.DB.batch(forgetSharing(env.DB));
	expect(await env.DB.prepare("SELECT tries FROM code_tries").first("tries")).toBe(1);
	await env.DB.prepare("UPDATE code_tries SET day = day - 1").run();
	await env.DB.batch(forgetSharing(env.DB));
	expect(await env.DB.prepare("SELECT count(*) AS n FROM code_tries").first("n")).toBe(0);
});

it("stops someone suspended from trying, whatever they type", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await suspend(sam);
	const right = await tryCode(sam, await codeOf(ana));
	expect(right.status).toBe(403);
	expect(await tryCode(sam, "2222-2222")).toEqual(right);
});

it("still shows requests while somebody else is suspended", async () => {
	const [sam, ana, bo] = [await person("Sam"), await person("Ana"), await person("Bo")];
	await suspend(bo);
	await tryCode(sam, await codeOf(ana));
	expect((await sharing(ana)).requests).toHaveLength(1);
});

it("takes back a request by code, and ends it when they are blocked", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await tryCode(sam, await codeOf(ana));
	expect(await sam.status("DELETE", "/sharing/links")).toBe(204);
	expect((await sharing(ana)).requests).toEqual([]);
	await tryCode(sam, await codeOf(ana));
	expect((await sharing(ana)).requests).toHaveLength(1);
	expect(await ana.status("PUT", `/blocks/${sam.id}`)).toBe(204);
	expect((await sharing(ana)).requests).toEqual([]);
	expect((await yes(ana, sam)).status).toBe(404);
});

it("shows whoever is asked by code no photo of someone they share nothing with", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await env.DB.prepare("UPDATE people SET photo = 'face' WHERE id = ?").bind(sam.id).run();
	await tryCode(sam, await codeOf(ana));
	expect((await sharing(ana)).requests).toMatchObject([{ photo: null, code: expect.any(String) }]);
});

it("shows a request by code as asked once they are asked from a list too", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await join(ana, await sam.link(await sam.make()));
	await tryCode(sam, await codeOf(ana));
	expect((await sharing(sam)).asked).toEqual([]);
	const ask = { names: ["Ana"], meals: true };
	expect(await sam.status("PUT", `/sharing/requests/${ana.id}`, ask)).toBe(204);
	expect((await sharing(sam)).asked).toMatchObject([{ id: ana.id }]);
	expect((await sharing(ana)).requests).toHaveLength(1);
});

it("shares a table and a list with one yes to an invite", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const list = await sam.make("Sunday lunches");
	const { code, list: isBoth } = await invite(sam, list);
	expect(isBoth).toBe(true);
	expect(await look(code)).toEqual({
		from: "Sam",
		meals: true,
		list: { name: "Sunday lunches", audience: "people" },
	});
	expect((await sam.read()).lists[0]?.links).toBe(1);
	expect(await accept(ana, code, { list: true })).toEqual({ id: sam.id, list });
	expect((await sharing(sam)).people).toHaveLength(1);
	expect(await membersOf(ana, list)).toBe(2);
	expect(await look(code)).toEqual({ error: "no_invitation" });
});

it("joins only the table when an older app says yes to both", async () => {
	const [sam, ana, bo] = [await person("Sam"), await person("Ana"), await person("Bo")];
	const list = await sam.make();
	expect(await accept(ana, (await invite(sam, list)).code)).toEqual({ id: sam.id });
	await tryCode(sam, await codeOf(bo), { list });
	expect((await yes(bo, sam)).status).toBe(204);
	expect((await sharing(sam)).people).toHaveLength(2);
	expect(await membersOf(sam, list)).toBe(1);
});

it("shares both with one yes to a request, and neither with a no", async () => {
	const [sam, ana, bo] = [await person("Sam"), await person("Ana"), await person("Bo")];
	const list = await sam.make("Out", "public");
	for (const who of [ana, bo]) {
		await tryCode(sam, await codeOf(who), { list });
	}
	expect((await sharing(ana)).requests).toMatchObject([
		{ list: { name: "Out", audience: "public" } },
	]);
	expect((await yes(ana, sam, { list: true, shown: true })).status).toBe(204);
	expect(await membersOf(ana, list)).toBe(2);
	expect(await bo.status("DELETE", `/sharing/requests/${sam.id}`)).toBe(204);
	expect((await yes(bo, sam, { list: true })).status).toBe(404);
	expect(await membersOf(sam, list)).toBe(2);
	expect((await sharing(sam)).people).toHaveLength(1);
});

it("adds the list to a request to someone in another list, and says so to its sender", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await join(ana, await sam.link(await sam.make()));
	const list = await sam.make("New");
	const ask = (more: object) =>
		sam.status("PUT", `/sharing/requests/${ana.id}`, { names: [], meals: true, ...more });
	expect(await ask({})).toBe(204);
	expect(await ask({ list })).toBe(204);
	expect((await sharing(sam)).asked).toMatchObject([{ id: ana.id, list }]);
	expect((await yes(ana, sam, { list: true })).status).toBe(204);
	expect(await membersOf(ana, list)).toBe(2);
});

it("lets nobody be asked to a list that isn't theirs, or is only for its owner", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	for (const list of [await ana.make(), await sam.make("Mine", "me"), "x", 3]) {
		expect((await invite(sam, list)).error).toBe("no_list");
		expect((await tryCode(sam, await codeOf(ana), { list })).status).toBe(404);
	}
	expect((await sharing(ana)).requests).toEqual([]);
});

it("ends invites for both with the list's own links, and keeps requests for the table", async () => {
	const [sam, ana, bo] = [await person("Sam"), await person("Ana"), await person("Bo")];
	const list = await sam.make();
	const start = async () => {
		const { code } = await invite(sam, list);
		await tryCode(sam, await codeOf(ana), { list });
		return code;
	};
	const isOver = async (code: string) => {
		expect(await look(code)).toEqual({ error: "no_invitation" });
		expect((await sharing(ana)).requests).toHaveLength(1);
		expect((await sharing(ana)).requests[0]).not.toHaveProperty("list");
	};
	let code = await start();
	expect(await sam.status("DELETE", `/lists/${list}/links`)).toBe(204);
	await isOver(code);

	code = await start();
	await join(bo, await sam.link(list));
	expect(await sam.status("DELETE", `/lists/${list}/people/${bo.id}`)).toBe(204);
	await isOver(code);

	code = await start();
	expect(await sam.status("PUT", `/lists/${list}`, { name: "Us", audience: "me" })).toBe(204);
	await isOver(code);
	expect((await yes(ana, sam, { list: true })).status).toBe(204);
	expect(await membersOf(sam, list)).toBe(1);
});

it("still shares a table when the list has no room", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const list = await sam.make();
	const { code } = await invite(sam, list);
	for (let made = 0; made < 9; made += 1) {
		const other = await person(`P${made}`);
		await env.DB.prepare("INSERT INTO list_people (list_id, person_id, joined_at) VALUES (?, ?, 1)")
			.bind(list, other.id)
			.run();
	}
	expect(await accept(ana, code, { list: true })).toEqual({ id: sam.id });
	expect((await sharing(ana)).people).toHaveLength(1);
});

it("lets someone at the table into the list of an invite for both", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await accept(ana, (await invite(sam)).code);
	const list = await sam.make();
	const { code } = await invite(sam, list);
	expect(await accept(ana, code, { list: true })).toEqual({ id: sam.id, list });
	expect(await look(code)).toEqual({ error: "no_invitation" });
});

it("keeps which names are someone's account for their owner only, until it is undone", async () => {
	const [sam, ana, eve] = [await person("Sam"), await person("Ana"), await person("Eve")];
	await join(ana, await sam.link(await sam.make()));
	const before = await sharing(ana);
	const link = (other: Person, names: Array<string>) =>
		sam.status("PUT", `/sharing/linked/${other.id}`, { names });
	expect(await link(ana, ["An", " Annie "])).toBe(204);
	expect((await sharing(sam)).linked).toEqual([{ id: ana.id, names: ["An", "Annie"] }]);
	// It shares nothing, and she can't tell.
	expect(await sharing(ana)).toEqual(before);
	expect((await sharing(sam)).people).toEqual([]);
	// Nobody can look for people with it.
	expect(await link(eve, ["Eve"])).toBe(404);
	expect(await sam.status("PUT", "/sharing/linked/nobody", { names: ["Eve"] })).toBe(404);
	expect(await link(sam, ["Me"])).toBe(404);
	expect(await link(ana, [])).toBe(204);
	expect((await sharing(sam)).linked).toEqual([]);
});

it("ends a link when either blocks the other", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await join(ana, await sam.link(await sam.make()));
	expect(await sam.status("PUT", `/sharing/linked/${ana.id}`, { names: ["An"] })).toBe(204);
	expect(await ana.status("PUT", `/blocks/${sam.id}`)).toBe(204);
	expect((await sharing(sam)).linked).toEqual([]);
});
