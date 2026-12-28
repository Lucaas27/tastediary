import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { forgetPlanLinks } from "../src/plans.ts";
import type { PlanSeen } from "../src/plans.ts";
import { person, request } from "./people.ts";
import type { Person } from "./people.ts";

const place = {
	name: "Noodle Yard",
	address: "14 Lantern Street, Manchester",
	kind: "Restaurant",
	overtureId: "0f3a",
	position: { longitude: -2.2371, latitude: 53.4794 },
};
const plan = { place, on: "2027-02-13", at: "19:30", people: ["Ana", "Grandma"] };

/** Only the clock stands still. Everything else goes on as it does. */
const at = (time: string) => vi.setSystemTime(new Date(time));
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	at("2027-02-10T12:00:00Z");
});
afterEach(() => {
	vi.useRealTimers();
});

/** The database has a clock of its own, so a session has to be new in both. */
async function someone(name: string) {
	const who = await person(name);
	await env.DB.prepare("UPDATE sessions SET last_used_at = 1800000000 WHERE person_id = ?")
		.bind(who.id)
		.run();
	return who;
}
const save = (who: Person, id: string, more: object = {}) =>
	who.status("PUT", `/plans/${id}`, { ...plan, ...more });
const mine = async (who: Person) =>
	(await (await who.call("GET", "/plans")).json<{ plans: Array<object> }>()).plans;
async function link(who: Person, id: string) {
	const response = await who.call("POST", `/plans/${id}/links`);
	expect(response.status).toBe(201);
	return (await response.json<{ code: string }>()).code;
}
const look = (code: unknown) => request("POST", "/plans/look", undefined, { code });

it("keeps someone's plans for them, and nobody else's", async () => {
	const [sam, ana] = [await someone("Sam"), await someone("Ana")];
	expect(await save(sam, "one")).toBe(204);
	// The phone makes the ID, so another person may have the same one.
	expect(await save(ana, "one", { people: [], from: "Sam" })).toBe(204);
	expect(await mine(sam)).toEqual([{ id: "one", ...plan }]);
	expect(await mine(ana)).toEqual([{ id: "one", ...plan, people: [], from: "Sam" }]);

	expect(await save(sam, "one", { at: "20:00" })).toBe(204);
	expect(await mine(sam)).toEqual([{ id: "one", ...plan, at: "20:00" }]);
	expect(await sam.status("DELETE", "/plans/one")).toBe(204);
	// Asking twice, because the first answer was lost, is fine.
	expect(await sam.status("DELETE", "/plans/one")).toBe(204);
	expect(await mine(sam)).toEqual([]);
	expect(await mine(ana)).toHaveLength(1);
});

it("takes a plan from long ago and up to a year ahead", async () => {
	const sam = await someone("Sam");
	expect(await save(sam, "past", { on: "2025-01-01" })).toBe(204);
	expect(await save(sam, "year", { on: "2028-02-10" })).toBe(204);
	expect(await save(sam, "later", { on: "2028-03-10" })).toBe(400);
});

it.each([
	{ on: "2027-02-30" },
	{ on: 7 },
	{ at: "25:00" },
	{ place: {} },
	{ people: "Ana" },
	{ people: [""] },
	{ people: [7] },
	{ people: Array.from({ length: 51 }, () => "Ana") },
	{ from: 7 },
])("refuses what isn't a plan: %j", async (more) => {
	const sam = await someone("Sam");
	expect(await save(sam, "one", more)).toBe(400);
	expect(await mine(sam)).toEqual([]);
});

it("shows whoever has a link the place, day, time and who sent it, and no other names", async () => {
	const sam = await someone("Sam");
	await save(sam, "one");
	const code = await link(sam, "one");
	const answer = await (await look(code)).text();
	expect(JSON.parse(answer)).toEqual({
		id: "one",
		from: "Sam",
		place,
		on: "2027-02-13",
		at: "19:30",
		ends: "2027-02-20T19:30:00.000Z",
	});
	expect(answer).not.toMatch(/Ana|Grandma/);
	// Only a hash of the code is kept.
	const { results } = await env.DB.prepare("SELECT * FROM plan_links").all();
	expect(JSON.stringify(results)).not.toContain(code);
});

it("shows a change to everyone who has a link, and nothing once it is removed", async () => {
	const sam = await someone("Sam");
	await save(sam, "one");
	const [first, second] = [await link(sam, "one"), await link(sam, "one")];
	await save(sam, "one", { at: "20:00" });
	for (const code of [first, second]) {
		expect((await (await look(code)).json<PlanSeen>()).at).toBe("20:00");
	}
	await sam.call("DELETE", "/plans/one");
	for (const code of [first, "x".repeat(43), "short", undefined]) {
		const response = await look(code);
		expect([response.status, await response.json()]).toEqual([404, { error: "gone" }]);
	}
});

it("makes links only for one's own plan, and only while they would work", async () => {
	const [sam, ana] = [await someone("Sam"), await someone("Ana")];
	await save(sam, "one");
	expect(await ana.status("POST", "/plans/one/links")).toBe(404);
	at("2027-02-20T19:30:00Z");
	expect(await sam.status("POST", "/plans/one/links")).toBe(404);
});

it("stops a link a week after the day, and keeps the plan", async () => {
	const sam = await someone("Sam");
	await save(sam, "one");
	const code = await link(sam, "one");
	at("2027-02-20T19:29:00Z");
	await forgetPlanLinks(env.DB);
	expect((await look(code)).status).toBe(200);
	at("2027-02-20T19:30:00Z");
	expect((await look(code)).status).toBe(404);
	await forgetPlanLinks(env.DB);
	expect(await env.DB.prepare("SELECT count(*) AS n FROM plan_links").first("n")).toBe(0);
	expect(await mine(sam)).toHaveLength(1);
});

it("stops the links of someone we suspended, and works again after", async () => {
	const sam = await someone("Sam");
	await save(sam, "one");
	const code = await link(sam, "one");
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(sam.id).run();
	expect((await look(code)).status).toBe(404);
	await env.DB.prepare("DELETE FROM suspensions").run();
	expect((await look(code)).status).toBe(200);
});

it("limits how many one person has, and still takes changes", async () => {
	const sam = await someone("Sam");
	await env.DB.prepare(
		`WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
		INSERT INTO plans (person_id, id, starts_at, body) SELECT ?, 'p' || i, 1, ? FROM n`,
	)
		.bind(sam.id, JSON.stringify(plan))
		.run();
	expect(await save(sam, "more")).toBe(409);
	expect(await save(sam, "p7", { at: "12:00" })).toBe(204);
});

it("has a page that is the same for everyone and may ask only our own server", async () => {
	const response = await request("GET", "/plan");
	expect(response.status).toBe(200);
	const policy = response.headers.get("Content-Security-Policy");
	expect(policy).toContain("default-src 'none'");
	expect(policy).toContain("connect-src 'self'");
	expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
	const html = await response.text();
	const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)?.[1] ?? "";
	expect(script).toContain('fetch("/plans/look"');
	// What people wrote never goes in as HTML.
	expect(script).not.toMatch(/innerHTML|insertAdjacent|document\.write/);
});
