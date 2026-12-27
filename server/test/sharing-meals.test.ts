import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Sharer = {
	id: string;
	meals: { mine: boolean; theirs: boolean };
	agreement: string | null;
};
type Sharing = { people: Array<Sharer>; requests: Array<{ id: string; meals: boolean }> };

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM people").run();
});

const sharing = async (who: Person) => (await who.call("GET", "/sharing")).json<Sharing>();
const pairOf = async (who: Person) => (await sharing(who)).people[0];
/** An app from before meals leaves `meals` out. */
const invite = async (who: Person, meals?: boolean) => {
	const response = await who.call("POST", "/sharing/links", { names: [], meals });
	expect(response.status).toBe(200);
	return (await response.json<{ code: string }>()).code;
};
const accept = (who: Person, code: string, meals?: boolean) =>
	who.status("POST", "/sharing/join", { code, names: [], meals });
const agree = (who: Person, other: Person) =>
	who.status("PUT", `/sharing/people/${other.id}/meals`);
const look = async (code: string) =>
	(await request("POST", "/sharing/look", undefined, { code })).json<object>();
const none = { mine: false, theirs: false };
const both = { mine: true, theirs: true };

async function pair(theirs?: boolean, mine?: boolean) {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	expect(await accept(ana, await invite(sam, theirs), mine)).toBe(200);
	return { sam, ana };
}

it("asks people again who share scores already", async () => {
	const { sam, ana } = await pair();
	expect(await pairOf(sam)).toMatchObject({ meals: none, agreement: null });

	expect(await agree(sam, ana)).toBe(204);
	expect(await pairOf(sam)).toMatchObject({
		meals: { mine: true, theirs: false },
		agreement: null,
	});
	expect(await pairOf(ana)).toMatchObject({
		meals: { mine: false, theirs: true },
		agreement: null,
	});

	expect(await agree(ana, sam)).toBe(204);
	const [one, other] = [await pairOf(sam), await pairOf(ana)];
	expect(one).toMatchObject({ meals: both, agreement: expect.stringMatching(/^[\w-]{43}$/) });
	expect(other?.agreement).toBe(one?.agreement);
});

it("starts at once when an invite and its answer are both about meals", async () => {
	const { sam, ana } = await pair(true, true);
	expect(await pairOf(sam)).toMatchObject({ meals: both, agreement: expect.any(String) });
	expect((await pairOf(ana))?.agreement).toBe((await pairOf(sam))?.agreement);
});

it("is only about scores when either app is from before meals", async () => {
	const old = await pair(undefined, true);
	expect(await pairOf(old.ana)).toMatchObject({
		meals: { mine: true, theirs: false },
		agreement: null,
	});
	const older = await pair(true, undefined);
	expect(await pairOf(older.ana)).toMatchObject({
		meals: { mine: false, theirs: true },
		agreement: null,
	});
});

it("says before the answer whether an invite or a request is about meals", async () => {
	const { sam, ana } = { sam: await person("Sam"), ana: await person("Ana") };
	expect(await look(await invite(sam, true))).toEqual({ from: "Sam", meals: true });
	expect(await look(await invite(sam))).toEqual({ from: "Sam", meals: false });

	expect(await join(ana, await sam.link(await sam.make()))).toBe(200);
	const path = `/sharing/requests/${ana.id}`;
	expect(await sam.status("PUT", path, { names: [], meals: true })).toBe(204);
	expect((await sharing(ana)).requests).toMatchObject([{ id: sam.id, meals: true }]);
	const yes = `/sharing/requests/${sam.id}/yes`;
	expect(await ana.status("POST", yes, { names: [], meals: true })).toBe(204);
	expect(await pairOf(sam)).toMatchObject({ meals: both, agreement: expect.any(String) });
});

it("starts when both asked about meals", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	expect(await join(ana, await sam.link(await sam.make()))).toBe(200);
	for (const [one, other] of [
		[sam, ana],
		[ana, sam],
	] as const) {
		const path = `/sharing/requests/${other.id}`;
		expect(await one.status("PUT", path, { names: [], meals: true })).toBe(204);
	}
	expect(await pairOf(sam)).toMatchObject({ meals: both, agreement: expect.any(String) });
});

it("keeps its key when someone says yes twice, and gets another after stopping", async () => {
	const { sam, ana } = await pair(true, true);
	const first = (await pairOf(sam))?.agreement;
	expect(await agree(sam, ana)).toBe(204);
	expect((await pairOf(sam))?.agreement).toBe(first);

	expect(await sam.status("DELETE", `/sharing/people/${ana.id}`)).toBe(204);
	expect(await accept(ana, await invite(sam, true), true)).toBe(200);
	expect((await pairOf(sam))?.agreement).toEqual(expect.any(String));
	expect((await pairOf(sam))?.agreement).not.toBe(first);
});

it("counts a yes to an invite between two who share scores already", async () => {
	const { sam, ana } = await pair();
	const tom = await person("Tom");
	const code = await invite(sam, true);
	expect(await accept(ana, code, true)).toBe(200);
	expect(await pairOf(sam)).toMatchObject({ meals: both, agreement: expect.any(String) });
	expect((await pairOf(ana))?.agreement).toBe((await pairOf(sam))?.agreement);
	// It was used, so it works for nobody else.
	expect(await accept(tom, code, true)).toBe(404);
});

it("leaves an invite for someone else when it changes nothing", async () => {
	const { sam, ana } = await pair(true, true);
	const key = (await pairOf(sam))?.agreement;
	const code = await invite(sam, true);
	expect(await accept(ana, code, true)).toBe(200);
	expect((await pairOf(sam))?.agreement).toBe(key);
	expect(await accept(await person("Tom"), code, true)).toBe(200);
});

it("takes no yes to meals from an invite or an app that is only about scores", async () => {
	const first = await pair();
	expect(await accept(first.ana, await invite(first.sam), true)).toBe(200);
	expect(await pairOf(first.ana)).toMatchObject({ meals: { mine: true, theirs: false } });
	const second = await pair();
	expect(await accept(second.ana, await invite(second.sam, true))).toBe(200);
	expect(await pairOf(second.ana)).toMatchObject({ meals: none, agreement: null });
});

it("counts a request, or a yes to one, between two who share scores already", async () => {
	const { sam, ana } = await pair();
	expect(await join(ana, await sam.link(await sam.make()))).toBe(200);
	const body = { names: [], meals: true };
	expect(await sam.status("PUT", `/sharing/requests/${ana.id}`, body)).toBe(204);
	expect(await pairOf(ana)).toMatchObject({ meals: { mine: false, theirs: true } });
	expect(await ana.status("POST", `/sharing/requests/${sam.id}/yes`, body)).toBe(204);
	expect(await pairOf(sam)).toMatchObject({ meals: both, agreement: expect.any(String) });
});

it("can't be agreed with a stranger, or with someone suspended", async () => {
	const { sam, ana } = await pair();
	const eve = await person("Eve");
	expect(await agree(eve, sam)).toBe(404);
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(ana.id).run();
	expect(await agree(sam, ana)).toBe(404);
});
