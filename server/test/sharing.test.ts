import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { forgetSharing } from "../src/sharing.ts";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Someone = { id: string; name: string | null; code: string | null; photo: string | null };
type Sharing = {
	people: Array<Someone & { names: Array<string> }>;
	requests: Array<Someone>;
	asked: Array<{ id: string; name: string | null }>;
	links: number;
	hidden: Array<string>;
};

beforeEach(async () => {
	// Everything here goes with the people.
	await env.DB.prepare("DELETE FROM people").run();
});

const count = (table: string) => env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first("n");

const sharing = async (who: Person) => (await who.call("GET", "/sharing")).json<Sharing>();
const answer = async (who: Person, method: string, path: string, body?: unknown) => {
	const response = await who.call(method, path, body);
	const { error } = await response.json<{ error?: string }>().catch((): { error?: string } => ({}));
	return error ?? response.status;
};
const invite = async (who: Person, names: Array<string> = []) => {
	const response = await who.call("POST", "/sharing/links", { names });
	expect(response.status).toBe(200);
	return (await response.json<{ code: string }>()).code;
};
const accept = (who: Person, code: string, names: Array<string> = []) =>
	answer(who, "POST", "/sharing/join", { code, names });
const askFor = (who: Person, other: Person, names: Array<string> = []) =>
	answer(who, "PUT", `/sharing/requests/${other.id}`, { names });
const yes = (who: Person, other: Person, names: Array<string> = []) =>
	answer(who, "POST", `/sharing/requests/${other.id}/yes`, { names });
const no = (who: Person, other: Person) => answer(who, "DELETE", `/sharing/requests/${other.id}`);
const isShared = async (one: Person, other: Person) => {
	const [mine, theirs] = [await sharing(one), await sharing(other)];
	const both = [
		mine.people.some(({ id }) => id === other.id),
		theirs.people.some(({ id }) => id === one.id),
	];
	expect(both[0]).toBe(both[1]);
	return both[0];
};
/** Sam and Ana, in a list together. */
async function inAList() {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const list = await sam.make();
	expect(await join(ana, await sam.link(list))).toBe(200);
	return { sam, ana, list };
}
const look = async (code: unknown) => {
	const response = await request("POST", "/sharing/look", undefined, { code });
	return { status: response.status, ...(await response.json<object>()) };
};
const fill = async (who: Person, table: "sharing" | "sharing_requests", many: number) => {
	for (let made = 0; made < many; made += 1) {
		const other = await person(`P${made}`);
		const pairs =
			table === "sharing"
				? [[who, other] as const, [other, who] as const]
				: [[who, other] as const];
		await env.DB.batch(
			pairs.map(([one, two]) =>
				env.DB.prepare(
					`INSERT INTO ${table} (person_id, other_id, names) VALUES (?, ?, '[]')`,
				).bind(one.id, two.id),
			),
		);
	}
};

it("lets two people share by an invite, each with their own names for the other", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const code = await invite(sam, ["Ana", " Anita ", "Ana"]);
	expect((await sharing(sam)).links).toBe(1);
	expect(await look(code)).toEqual({ status: 200, from: "Sam", meals: false });
	expect(await isShared(sam, ana)).toBe(false);

	const response = await ana.call("POST", "/sharing/join", { code, names: ["Sammy"] });
	expect([response.status, await response.json()]).toEqual([200, { id: sam.id }]);
	expect((await sharing(sam)).people).toEqual([
		{
			id: ana.id,
			name: "Ana",
			code: expect.any(String),
			photo: null,
			names: ["Ana", "Anita"],
			meals: { mine: false, theirs: false },
			agreement: null,
		},
	]);
	expect((await sharing(ana)).people).toMatchObject([{ id: sam.id, names: ["Sammy"] }]);
	expect((await sharing(sam)).links).toBe(0);
	expect(await look(code)).toEqual({ status: 404, error: "no_invitation" });
});

it("lets one person in when two open the same invite at once", async () => {
	const [sam, ana, eve] = [await person("Sam"), await person("Ana"), await person("Eve")];
	const code = await invite(sam);
	const answers = await Promise.all([accept(ana, code), accept(eve, code)]);
	expect(answers.map(String).toSorted()).toEqual(["200", "no_invitation"]);
	expect((await sharing(sam)).people).toHaveLength(1);
});

it("tells someone that an invite is their own, and leaves it working", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const code = await invite(sam);
	expect(await accept(sam, code)).toBe("own_invitation");
	expect(await accept(ana, code)).toBe(200);
});

it("doesn't use up an invite from someone they share with already", async () => {
	const [sam, ana, eve] = [await person("Sam"), await person("Ana"), await person("Eve")];
	expect(await accept(ana, await invite(sam), ["Sam"])).toBe(200);
	const code = await invite(sam);
	expect(await accept(ana, code, ["Other"])).toBe(200);
	expect((await sharing(ana)).people[0]?.names).toEqual(["Sam"]);
	expect(await accept(eve, code)).toBe(200);
});

it("ends an invite after 14 days, or when they are all stopped", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const old = await invite(sam);
	const { left } = (await env.DB.prepare(
		"SELECT expires_at - unixepoch() AS left FROM sharing_links WHERE person_id = ?",
	)
		.bind(sam.id)
		.first<{ left: number }>()) ?? { left: 0 };
	expect(Math.round(left / 86_400)).toBe(14);
	await env.DB.prepare("UPDATE sharing_links SET expires_at = unixepoch()").run();
	expect((await sharing(sam)).links).toBe(0);
	expect(await look(old)).toMatchObject({ error: "no_invitation" });
	expect(await accept(ana, old)).toBe("no_invitation");

	const stopped = await invite(sam);
	expect(await sam.status("DELETE", "/sharing/links")).toBe(204);
	expect(await accept(ana, stopped)).toBe("no_invitation");
});

it("keeps only a scrambled code, and answers nonsense like an invite that is gone", async () => {
	const sam = await person("Sam");
	const code = await invite(sam);
	const { results } = await env.DB.prepare("SELECT * FROM sharing_links").all();
	expect(JSON.stringify(results)).not.toContain(code);
	for (const wrong of ["", "x", 7, null, { code }]) {
		expect(await look(wrong)).toMatchObject({ error: "no_invitation" });
	}
});

it("asks only someone in a list with them, who says yes", async () => {
	const { sam, ana } = await inAList();
	const eve = await person("Eve");
	expect(await askFor(sam, eve)).toBe("no_person");
	expect(await askFor(sam, sam)).toBe("no_person");
	expect(await askFor(sam, ana, ["Ana"])).toBe(204);
	expect((await sharing(sam)).asked).toEqual([{ id: ana.id, name: "Ana" }]);
	expect((await sharing(ana)).requests).toMatchObject([{ id: sam.id, name: "Sam" }]);
	expect(await isShared(sam, ana)).toBe(false);
	// Only the one who was asked can say yes.
	expect(await yes(sam, ana)).toBe("no_person");
	expect(await yes(ana, sam, ["Sam"])).toBe(204);
	expect(await isShared(sam, ana)).toBe(true);
	expect((await sharing(sam)).people[0]?.names).toEqual(["Ana"]);
	expect([(await sharing(sam)).asked, (await sharing(ana)).requests]).toEqual([[], []]);
});

it("keeps a no for 30 days, without saying that it was one", async () => {
	const { sam, ana } = await inAList();
	expect(await askFor(sam, ana)).toBe(204);
	expect(await no(ana, sam)).toBe(204);
	expect((await sharing(ana)).requests).toEqual([]);
	expect((await sharing(sam)).asked).toHaveLength(1);
	expect(await askFor(sam, ana)).toBe("asked_already");
	expect(await yes(ana, sam)).toBe("no_person");
	// Taking requests back doesn't wipe the no.
	expect(await sam.status("DELETE", "/sharing/links")).toBe(204);
	expect(await askFor(sam, ana)).toBe(204);
	expect((await sharing(ana)).requests).toEqual([]);
	await env.DB.prepare("UPDATE sharing_requests SET declined_at = declined_at - 30 * 86400").run();
	// It still waits, for all that Sam knows.
	await env.DB.batch(forgetSharing(env.DB));
	expect((await sharing(sam)).asked).toHaveLength(1);
	expect((await sharing(ana)).requests).toEqual([]);
	expect(await askFor(sam, ana)).toBe("asked_already");
	expect((await sharing(ana)).requests).toHaveLength(1);
});

it("lets whoever said no ask later, which is their yes", async () => {
	const { sam, ana } = await inAList();
	await askFor(sam, ana);
	await no(ana, sam);
	expect(await askFor(ana, sam)).toBe(204);
	expect(await isShared(sam, ana)).toBe(true);
	expect((await sharing(sam)).asked).toEqual([]);
});

it("shares at once when both asked", async () => {
	const { sam, ana } = await inAList();
	await askFor(sam, ana, ["Ana"]);
	expect(await askFor(ana, sam, ["Sam"])).toBe(204);
	expect(await isShared(sam, ana)).toBe(true);
	expect((await sharing(sam)).people[0]?.names).toEqual(["Ana"]);
	expect((await sharing(ana)).people[0]?.names).toEqual(["Sam"]);
	expect(await askFor(sam, ana)).toBe(204);
	for (const who of [sam, ana]) {
		expect(await sharing(who)).toMatchObject({ requests: [], asked: [] });
	}
});

it("clears what waits between two people once an invite brings them together", async () => {
	const { sam, ana } = await inAList();
	await askFor(sam, ana);
	expect(await accept(ana, await invite(sam))).toBe(200);
	expect((await sharing(ana)).requests).toEqual([]);
	expect((await sharing(sam)).asked).toEqual([]);
});

it("takes back a request that waits", async () => {
	const { sam, ana } = await inAList();
	await askFor(sam, ana);
	expect(await sam.status("DELETE", "/sharing/links")).toBe(204);
	expect((await sharing(ana)).requests).toEqual([]);
	expect(await yes(ana, sam)).toBe("no_person");
});

it("lets 20 invites and requests wait, counted together", async () => {
	const { sam, ana } = await inAList();
	await fill(sam, "sharing_requests", 18);
	await invite(sam);
	const code = await invite(sam);
	expect(await answer(sam, "POST", "/sharing/links", { names: [] })).toBe("too_many_invites");
	expect(await askFor(sam, ana)).toBe("too_many_invites");
	expect(await accept(ana, code)).toBe(200);
	expect(await answer(sam, "POST", "/sharing/links", { names: [] })).toBe(200);
});

it("shares with 20 people at most, on either side, and keeps the invite", async () => {
	const { sam, ana } = await inAList();
	await fill(sam, "sharing", 20);
	const code = await invite(sam);
	expect(await accept(ana, code)).toBe("too_many_people");
	await askFor(sam, ana);
	expect(await yes(ana, sam)).toBe("too_many_people");
	expect(await askFor(ana, sam)).toBe("too_many_people");
	expect(await isShared(sam, ana)).toBe(false);
	const [gone] = (await sharing(sam)).people;
	expect(await sam.status("DELETE", `/sharing/people/${gone?.id}`)).toBe(204);
	expect(await accept(ana, code)).toBe(200);
	expect((await sharing(sam)).people).toHaveLength(20);
});

it("changes the names someone uses, and turns down what isn't names", async () => {
	const [sam, ana, eve] = [await person("Sam"), await person("Ana"), await person("Eve")];
	await accept(ana, await invite(sam));
	const change = (who: Person, other: Person, names: unknown) =>
		answer(who, "PUT", `/sharing/people/${other.id}`, { names });
	expect(await change(sam, ana, ["Ana", "Mum"])).toBe(204);
	expect((await sharing(sam)).people[0]?.names).toEqual(["Ana", "Mum"]);
	expect((await sharing(ana)).people[0]?.names).toEqual([]);
	expect(await change(eve, ana, ["Ana"])).toBe("no_person");
	const many = Array.from({ length: 21 }, (_, index) => `N${index}`);
	for (const wrong of [undefined, "Ana", [1], [""], [" "], ["x".repeat(101)], many]) {
		expect(await change(sam, ana, wrong)).toBe("invalid_names");
	}
	expect(await answer(sam, "POST", "/sharing/links", { names: "Ana" })).toBe("invalid_names");
});

it("stops both ways at once", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	await accept(ana, await invite(sam));
	expect(await ana.status("DELETE", `/sharing/people/${sam.id}`)).toBe(204);
	expect(await isShared(sam, ana)).toBe(false);
	expect(await env.DB.prepare("SELECT count(*) AS n FROM sharing").first("n")).toBe(0);
});

it("ends with a block, for good, whatever was waiting", async () => {
	const { sam, ana } = await inAList();
	await accept(ana, await invite(sam));
	const later = await invite(sam);
	expect(await ana.status("PUT", `/blocks/${sam.id}`)).toBe(204);
	expect(await isShared(sam, ana)).toBe(false);
	expect(await accept(ana, later)).toBe("no_invitation");
	expect(await ana.status("DELETE", `/blocks/${sam.id}`)).toBe(204);
	expect(await isShared(sam, ana)).toBe(false);

	const { sam: kim, ana: tom } = await inAList();
	await askFor(kim, tom);
	expect(await tom.status("PUT", `/blocks/${kim.id}`)).toBe(204);
	expect((await sharing(tom)).requests).toEqual([]);
	expect(await yes(tom, kim)).toBe("no_person");
	expect(await askFor(kim, tom)).toBe("no_person");
});

it("hides someone suspended until it ends, and closes their invites", async () => {
	const { sam, ana } = await inAList();
	await accept(ana, await invite(sam));
	const code = await invite(sam);
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(sam.id).run();
	expect(await isShared(sam, ana)).toBe(false);
	expect(await look(code)).toMatchObject({ error: "no_invitation" });
	expect(await sam.status("POST", "/sharing/links", { names: [] })).toBe(403);
	await env.DB.prepare("DELETE FROM suspensions").run();
	expect(await isShared(sam, ana)).toBe(true);
});

it("goes with a deleted account", async () => {
	const { sam, ana } = await inAList();
	await accept(ana, await invite(sam));
	await invite(sam);
	await sam.status("PUT", "/sharing/hidden", { place: "p", hidden: true });
	await env.DB.prepare("DELETE FROM people WHERE id = ?").bind(sam.id).run();
	expect((await sharing(ana)).people).toEqual([]);
	for (const table of ["sharing", "sharing_links", "hidden_scores"]) {
		expect(await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first("n")).toBe(0);
	}
});

it("hides a place's score, for them alone, before they share with anyone", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const hide = (place: unknown, hidden: unknown) =>
		answer(sam, "PUT", "/sharing/hidden", { place, hidden });
	expect(await hide("place-1", true)).toBe(204);
	expect(await hide("place-1", true)).toBe(204);
	expect(await hide("place-2", true)).toBe(204);
	expect(await hide("place-2", false)).toBe(204);
	expect((await sharing(sam)).hidden).toEqual(["place-1"]);
	expect((await sharing(ana)).hidden).toEqual([]);
	for (const [place, hidden] of [
		["", true],
		["x".repeat(101), true],
		[1, true],
		["p", "yes"],
	]) {
		expect(await hide(place, hidden)).toBe("invalid_place");
	}
});

it("lets people who share scores be asked into a list", async () => {
	const [sam, ana] = [await person("Sam"), await person("Ana")];
	const list = await sam.make();
	expect(await sam.status("PUT", `/lists/${list}/people/${ana.id}`)).toBe(404);
	await accept(ana, await invite(sam));
	expect(await sam.status("PUT", `/lists/${list}/people/${ana.id}`)).toBe(204);
	expect((await ana.read()).invitations).toMatchObject([{ id: list, from: "Sam" }]);
});

it("shows the photo of someone they share scores with, until it stops", async () => {
	const [sam, ana, eve] = [await person("Sam"), await person("Ana"), await person("Eve")];
	const photo = new Uint8Array([0xff, 0xd8, 0xff, 7, 0xff, 0xd9]);
	expect(await ana.status("PUT", "/me/photo", photo)).toBeLessThan(300);
	const see = (who: Person) => who.status("GET", `/people/${ana.id}/photo`);
	expect(await see(sam)).toBe(404);
	await accept(ana, await invite(sam));
	expect([await see(sam), await see(eve)]).toEqual([200, 404]);
	expect((await sharing(sam)).people[0]?.photo).toEqual(expect.any(String));
	await sam.status("DELETE", `/sharing/people/${ana.id}`);
	expect(await see(sam)).toBe(404);
});

it("deletes old invites and old answers each day, and nothing that still counts", async () => {
	const { sam, ana } = await inAList();
	const eve = await person("Eve");
	await invite(sam);
	await invite(sam);
	await askFor(sam, ana);
	await no(ana, sam);
	await env.DB.prepare(
		`INSERT INTO sharing_requests (person_id, other_id, names, declined_at, withdrawn)
		VALUES (?, ?, '[]', unixepoch() - 31 * 86400, 1)`,
	)
		.bind(sam.id, eve.id)
		.run();
	await env.DB.prepare(
		`UPDATE sharing_links SET expires_at = unixepoch() - 1
		WHERE code_hash = (SELECT min(code_hash) FROM sharing_links)`,
	).run();
	await env.DB.batch(forgetSharing(env.DB));
	expect([await count("sharing_links"), await count("sharing_requests")]).toEqual([1, 1]);
});

it("shares when both ask at the same moment", async () => {
	const { sam, ana } = await inAList();
	for (let tries = 0; tries < 5; tries += 1) {
		expect(await Promise.all([askFor(sam, ana, ["Ana"]), askFor(ana, sam, ["Sam"])])).toEqual([
			204, 204,
		]);
		expect(await isShared(sam, ana)).toBe(true);
		expect((await sharing(sam)).people[0]?.names).toEqual(["Ana"]);
		expect(await count("sharing_requests")).toBe(0);
		await sam.status("DELETE", `/sharing/people/${ana.id}`);
	}
});

it("leaves no request behind when an invite or a block comes at the same moment", async () => {
	const { sam, ana } = await inAList();
	const code = await invite(sam);
	await Promise.all([accept(ana, code), askFor(sam, ana)]);
	expect(await isShared(sam, ana)).toBe(true);
	expect(await count("sharing_requests")).toBe(0);
	await Promise.all([ana.status("PUT", `/blocks/${sam.id}`), askFor(sam, ana)]);
	expect(await count("sharing_requests")).toBe(0);
});

it("answers a second yes like the first", async () => {
	const { sam, ana } = await inAList();
	await askFor(sam, ana);
	expect(await Promise.all([yes(ana, sam), yes(ana, sam)])).toEqual([204, 204]);
	expect(await yes(ana, sam)).toBe(204);
	const eve = await person("Eve");
	const code = await invite(sam);
	expect(await Promise.all([accept(eve, code), accept(eve, code)])).toContain(200);
	expect(await isShared(sam, eve)).toBe(true);
});

it("doesn't show who said no when requests are taken back", async () => {
	const { sam, ana } = await inAList();
	const eve = await person("Eve");
	expect(await join(eve, await sam.link(await sam.make()))).toBe(200);
	await askFor(sam, ana);
	await askFor(sam, eve);
	await no(ana, sam);
	expect((await sharing(sam)).asked).toHaveLength(2);
	await sam.status("DELETE", "/sharing/links");
	expect((await sharing(sam)).asked).toEqual([]);
	for (const who of [ana, eve]) {
		expect(await askFor(sam, who)).toBe(204);
	}
	expect((await sharing(sam)).asked).toHaveLength(2);
});

it("lets someone suspended stop sharing and hide a score, but not start", async () => {
	const { sam, ana } = await inAList();
	await accept(ana, await invite(sam));
	const eve = await person("Eve");
	const code = await invite(eve);
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(sam.id).run();
	expect(await sam.status("PUT", "/sharing/hidden", { place: "p", hidden: true })).toBe(204);
	expect(await accept(sam, code)).toBe("suspended");
	expect(await askFor(sam, ana)).toBe("suspended");
	expect(await yes(sam, ana)).toBe("suspended");
	expect(await sam.status("DELETE", `/sharing/people/${ana.id}`)).toBe(204);
	await env.DB.prepare("DELETE FROM suspensions").run();
	expect(await isShared(sam, ana)).toBe(false);
});

it("treats someone suspended as gone when their names change", async () => {
	const { sam, ana } = await inAList();
	await accept(ana, await invite(sam));
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(sam.id).run();
	expect(await answer(ana, "PUT", `/sharing/people/${sam.id}`, { names: ["Sam"] })).toBe(
		"no_person",
	);
});
