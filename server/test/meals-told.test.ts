import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { pair, save, visit } from "./meal-makers.ts";
import type { Person } from "./people.ts";

type Notice = {
	aps: { alert: { title: string; body: string } };
	body: { kind: string; person?: string; visit?: string; list?: string };
};
let sent: Array<Notice> = [];

beforeEach(async () => {
	sent = [];
	await env.DB.prepare("DELETE FROM people").run();
	vi.spyOn(globalThis, "fetch").mockImplementation(async (address, init) => {
		sent.push(await new Request(address, init).json<Notice>());
		return new Response(null, { status: 200 });
	});
});
afterEach(() => {
	vi.restoreAllMocks();
});

const daysAgo = (days: number) =>
	new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const newToken = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", "");
const phoneOf = async (who: Person, wanted: object) =>
	expect(await who.status("PUT", "/me/device", { token: newToken(), ...wanted })).toBe(204);

async function withPhone(wanted: object = { meals: true }) {
	const made = await pair();
	await phoneOf(made.ana, wanted);
	const body = (more: object = {}) =>
		visit({ visitedOn: daysAgo(0), sharedWith: [made.tag], ...more });
	return { ...made, body };
}

it("tells someone of a meal they are tagged in, and not where, when or how it was", async () => {
	const { sam, body } = await withPhone();
	await save(sam, "v1", body({ note: "Shared words", noteShared: true }));
	expect(sent).toHaveLength(1);
	expect(sent[0]?.aps.alert).toEqual({
		title: "Sam added a visit with you",
		body: "Say how it was, and see what Sam gave it.",
	});
	expect(sent[0]?.body).toMatchObject({ kind: "meals", person: sam.id, visit: "v1" });
	for (const secret of ["Noodle", "ramen", "Shared words", "uk-1", daysAgo(0)]) {
		expect(JSON.stringify(sent)).not.toContain(secret);
	}
});

it("tells them once, however often the meal changes", async () => {
	const { sam, body } = await withPhone();
	await save(sam, "v1", body());
	await save(sam, "v1", body({ score: 3 }));
	await save(sam, "v1", body({ sharedWith: [] }));
	await save(sam, "v1", body());
	expect(sent).toHaveLength(1);
	await save(sam, "v2", body());
	expect(sent).toHaveLength(2);
});

it("tells nobody of a meal from before, such as when earlier ones are shared together", async () => {
	const { sam, body } = await withPhone();
	await save(sam, "v1", body({ visitedOn: daysAgo(4) }));
	await save(sam, "v2", body({ visitedOn: "odd" }));
	expect(sent).toEqual([]);
	await save(sam, "v3", body({ visitedOn: daysAgo(2) }));
	expect(sent).toHaveLength(1);
});

it("tells only phones that asked, which an older app never does", async () => {
	const { sam, ana, body } = await withPhone({ comments: true });
	await save(sam, "v1", body());
	expect(sent).toEqual([]);
	await phoneOf(ana, { meals: true });
	await save(sam, "v2", body());
	expect(sent).toHaveLength(1);
});

it("tells nobody of what they can't see", async () => {
	const { sam, tag, body } = await withPhone();
	await save(sam, "v1", body({ sharedWith: [{ ...tag, agreement: "old" }] }));
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(sam.id).run();
	await save(sam, "v2", body());
	expect(sent).toEqual([]);
});
