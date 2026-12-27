import { countProblem, tellOfUsage } from "../src/what-runs.ts";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { settingsOf } from "../src/owner.ts";
import { join, mail, person, request, testEnv } from "./people.ts";
import type { Person } from "./people.ts";

const host = "https://reports.tastediary.example.com";
const team = "https://made-up.cloudflareaccess.com";
const audience = "ab".repeat(32);
const owner = "owner@example.com";
const settings = {
	REPORTS_ADDRESS: "reports.tastediary.example.com",
	ACCESS_TEAM: team,
	ACCESS_APP: audience,
	OWNER_EMAIL: owner,
};
const ready = { ...testEnv, ...settings };

const { privateKey, publicKey } = await generateKeyPair("RS256");
const stranger = await generateKeyPair("RS256");
const keys = { keys: [{ ...(await exportJWK(publicKey)), alg: "RS256", kid: "one" }] };

beforeEach(async () => {
	vi.restoreAllMocks();
	mail.mockReset().mockResolvedValue({ messageId: "m" });
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
		// Nothing else is ever fetched.
		String(input) === `${team}/cdn-cgi/access/certs`
			? Response.json(keys)
			: new Response(null, { status: 500 }),
	);
	await env.DB.batch(
		["reports", "held_reports", "safety_log", "suspensions", "removed_photos"].map((table) =>
			env.DB.prepare(`DELETE FROM ${table}`),
		),
	);
});

type Claims = Parameters<typeof signed>[0];
const now = () => Math.floor(Date.now() / 1000);
const signed = (claims: ConstructorParameters<typeof SignJWT>[0], key: CryptoKey) =>
	new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "one" }).sign(key);
/** A note as Access signs it, with what a test changes. A claim that is undefined is left out. */
const noteWith = (claims: Claims = {}, key: CryptoKey = privateKey) =>
	signed(
		{
			aud: [audience],
			iss: team,
			email: owner,
			type: "app",
			iat: now(),
			exp: now() + 3600,
			...claims,
		},
		key,
	);
const note = await noteWith();

let calls = 0;
type Options = {
	method?: string;
	from?: string;
	headers?: Record<string, string>;
	form?: Record<string, string>;
	on?: object;
	note?: string | null;
};
async function ask(
	path: string,
	{ method, from = host, headers = {}, form, on = ready, note: given = note }: Options = {},
) {
	const context = createExecutionContext();
	const response = await app.request(
		`${from}${path}`,
		{
			method: method ?? (form ? "POST" : "GET"),
			headers: {
				"CF-Connecting-IP": `owner-${(calls += 1)}`,
				...(given && { "Cf-Access-Jwt-Assertion": given }),
				...headers,
			},
			body: form && new URLSearchParams(form),
		},
		on,
		context,
	);
	await waitOnExecutionContext(context);
	return response;
}
const read = async (path: string) => {
	const response = await ask(path);
	expect(response.status).toBe(200);
	return response.text();
};

const ours = { Origin: host, "Sec-Fetch-Site": "same-origin" };
const sealIn = (page: string) => /name="seal" value="([a-f\d]{64})"/.exec(page)?.[1] ?? "";
/** Opens the question and says yes, as the owner would. */
async function press(path: string, more: Record<string, string> = {}) {
	const question = await read(path);
	// The form goes where it says, or to its own address.
	const to = /<form method="post" action="([^"]+)"/.exec(question)?.[1] ?? path;
	const response = await ask(to, {
		form: {
			seal: sealIn(question),
			...(question.includes('name="reason"') && { reason: "spam" }),
			...more,
		},
		headers: ours,
	});
	return { question, status: response.status, to: response.headers.get("Location") };
}

const count = (table: string) =>
	env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>("n");
const report = async (who: Person, body: object) => {
	const id = crypto.randomUUID();
	expect(await who.status("PUT", `/reports/${id}`, { reason: "unkind", ...body })).toBe(204);
	return id;
};

const nasty = `<script>alert(1)</script>"'><img src=x onerror=alert(2)>`;
/** Sam, who has a face, shares a visit and a comment with Alex, both full of code. */
async function shared() {
	const [alex, sam] = [await person("Alex"), await person(`Sam ${nasty}`)];
	const us = await sam.make("Us");
	await env.DB.prepare("UPDATE lists SET name = ? WHERE id = ?").bind(`Us ${nasty}`, us).run();
	expect(await join(alex, await sam.link(us))).toBe(200);
	const body = {
		place: { name: `Place ${nasty}` },
		dishes: [nasty],
		visitedOn: "2026-12-20",
		photos: ["p.jpg"],
		note: nasty,
		noteShared: true,
		lists: [us],
	};
	const changes = [{ id: "v", kind: "visit", changedAt: 1, body }];
	expect(await sam.status("POST", "/diary/changes", { changes })).toBe(204);
	await env.PHOTOS.put(`people/${sam.id}/visits/v/p.jpg`, "the visit");
	const face = `people/${sam.id}/face.jpg`;
	await env.PHOTOS.put(face, "the face");
	await env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?").bind(face, sam.id).run();
	const comment = crypto.randomUUID();
	const path = `/lists/${us}/people/${sam.id}/entries/v/comments/${comment}`;
	expect(await sam.status("PUT", path, { words: nasty })).toBe(204);
	const visit = { personId: sam.id, listId: us, entryId: "v" };
	return { alex, sam, us, face, visit, comment: { ...visit, commentId: comment } };
}

const isHidden = async (response: Response) => {
	expect(response.status).toBe(404);
	expect(await response.text()).toBe('{"error":"not_found"}');
	expect(response.headers.get("Content-Security-Policy")).toBeNull();
};

/** Everywhere but at the reports' own address, "/" is the website, which is the same for everyone. */
const isTheWebsite = async (response: Response) => {
	expect(response.status).toBe(200);
	expect(await response.text()).toContain('<link rel="canonical" href="https://tastediary.app/">');
};

// Ways in that must fail.

it("answers as if it weren't there while any setting is missing or looks wrong", async () => {
	expect((await ask("/")).status).toBe(200);
	for (const name of Object.keys(settings)) {
		for (const value of [undefined, "", " ", "x"]) {
			await isTheWebsite(await ask("/", { on: { ...ready, [name]: value } }));
			await isHidden(await ask("/report/x", { on: { ...ready, [name]: value } }));
		}
	}
	// As the test server and every test but these run it.
	await isTheWebsite(await ask("/", { on: testEnv }));
	await isHidden(await ask("/report/x", { on: testEnv }));
	expect(settingsOf(env)).toBeUndefined();
});

it("never takes over the app's own address by a slip in the settings", () => {
	const at = (REPORTS_ADDRESS: string) => settingsOf({ ...env, ...settings, REPORTS_ADDRESS });
	for (const wrong of [
		"tastediary.lucasgomes.dev",
		"tastediary.lucasggomees.workers.dev",
		"reports.lucasggomees.workers.dev",
		"https://reports.example.com",
		"reports",
	]) {
		expect(at(wrong)).toBeUndefined();
	}
	expect(at("reports.tastediary.lucasgomes.dev\n")).toMatchObject({
		address: "reports.tastediary.lucasgomes.dev",
	});
	const elsewhere = "https://made-up.cloudflareaccess.com.example.com";
	expect(settingsOf({ ...env, ...settings, ACCESS_TEAM: elsewhere })).toBeUndefined();
});

it.each<[string, () => Promise<string | null>]>([
	["no note", async () => null],
	["words that aren't a note", async () => "made.up.note"],
	["another key", async () => noteWith({}, stranger.privateKey)],
	["another app of the same team", async () => noteWith({ aud: ["cd".repeat(32)] })],
	["no app", async () => noteWith({ aud: undefined })],
	["another team", async () => noteWith({ iss: "https://other.cloudflareaccess.com" })],
	["a note that is over", async () => noteWith({ iat: now() - 7200, exp: now() - 60 })],
	["a note that never ends", async () => noteWith({ exp: undefined })],
	["a note from days ago", async () => noteWith({ iat: now() - 3 * 86_400 })],
	["a note without its time", async () => noteWith({ iat: undefined })],
	["a note for later", async () => noteWith({ nbf: now() + 600 })],
	["someone else", async () => noteWith({ email: "someone@example.com" })],
	["an address that only begins the same", async () => noteWith({ email: `${owner}.evil.com` })],
	["several addresses", async () => noteWith({ email: [owner] })],
	["a service without an address", async () => noteWith({ email: undefined, common_name: "x" })],
	[
		"a note without a signature",
		async () => {
			const [, claims] = note.split(".");
			return `${btoa('{"alg":"none"}').replaceAll("=", "")}.${claims}.`;
		},
	],
	[
		"our public key used as a password",
		async () =>
			new SignJWT({ email: owner })
				.setProtectedHeader({ alg: "HS256", kid: "one" })
				.setIssuer(team)
				.setAudience(audience)
				.setIssuedAt()
				.setExpirationTime("1h")
				.sign(new TextEncoder().encode(JSON.stringify(keys.keys[0]))),
	],
])("lets nobody in with %s", async (_, make) => {
	const { alex, sam, visit } = await shared();
	const id = await report(alex, visit);
	const given = await make();
	for (const path of ["/", `/report/${id}`, `/report/${id}/held`, `/report/${id}/photos/0/file`]) {
		await isHidden(await ask(path, { note: given, headers: ours }));
	}
	for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
		await isHidden(await ask(`/report/${id}/do/ban`, { method, note: given, headers: ours }));
	}
	expect((await ask("/", { method: "HEAD", note: given })).status).toBe(404);
	expect(await count("suspensions")).toBe(0);
	expect(await sam.status("GET", "/me")).toBe(200);
});

it("takes the note only from the header that Access writes", async () => {
	await isHidden(await ask("/", { note: null, headers: { Cookie: `CF_Authorization=${note}` } }));
	await isHidden(await ask(`/?token=${note}`, { note: null }));
	await isHidden(await ask("/", { note: null, headers: { Authorization: `Bearer ${note}` } }));
	const known = { "Cf-Access-Authenticated-User-Email": owner };
	await isHidden(await ask("/", { note: null, headers: known }));
});

it("lets nobody in when the team's keys can't be fetched", async () => {
	const other = "https://other-team.cloudflareaccess.com";
	vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("down"));
	const on = { ...ready, ACCESS_TEAM: other };
	await isHidden(await ask("/", { on, note: await noteWith({ iss: other }) }));
});

it("isn't at any other address of the server, even for the owner", async () => {
	const { alex, visit } = await shared();
	const id = await report(alex, visit);
	for (const from of [
		"https://tastediary.lucasgomes.dev",
		"https://tastediary.lucasggomees.workers.dev",
		"https://reports.tastediary.example.com.evil.com",
		"https://x.reports.tastediary.example.com",
		"http://reports.tastediary.example.com",
	]) {
		const headers = { "X-Forwarded-Host": new URL(host).hostname };
		const answersAtHome = from.startsWith("https:") ? isTheWebsite : isHidden;
		await answersAtHome(await ask("/", { from, headers }));
		for (const path of [`/report/${id}`, `/report/${id}/do/ban`]) {
			await isHidden(await ask(path, { from, headers }));
		}
	}
});

it("answers nothing of the app at its own address", async () => {
	const { sam } = await shared();
	for (const path of ["/me", "/privacy", "/places/current"]) {
		const headers = { Authorization: `Bearer ${sam.key}` };
		await isHidden(await ask(path, { note: null, headers }));
		expect((await ask(path, { headers })).status).toBe(404);
	}
});

it("has pages of its own at two addresses of the app, and no answer for the app", async () => {
	for (const path of ["/health", "/lists"]) {
		await isHidden(await ask(path, { note: null }));
		expect(await read(path)).toMatch(/^<!DOCTYPE html>/);
	}
});

it("does nothing that another site asks for", async () => {
	const { alex, sam, visit } = await shared();
	const id = await report(alex, visit);
	const path = `/report/${id}/do/ban`;
	const seal = sealIn(await read(path));
	expect(seal).not.toBe("");
	for (const headers of new Array<Record<string, string>>(
		{},
		{ Origin: "null" },
		{ Origin: "https://evil.example" },
		{ Origin: "https://tastediary.lucasgomes.dev", "Sec-Fetch-Site": "same-site" },
		{ Origin: "http://reports.tastediary.example.com" },
		{ Origin: host, "Sec-Fetch-Site": "cross-site" },
		{ "Sec-Fetch-Site": "same-origin" },
	)) {
		expect((await ask(path, { form: { seal }, headers })).status).toBe(403);
	}
	const other = await noteWith({ jti: "another day" });
	const theirSeal = sealIn(await (await ask(path, { note: other })).text());
	const forClose = sealIn(await read(`/report/${id}/do/close`));
	for (const wrong of ["", "0".repeat(64), theirSeal, forClose]) {
		expect((await ask(path, { form: { seal: wrong }, headers: ours })).status).toBe(409);
	}
	expect((await ask(path, { form: {}, headers: ours })).status).toBe(409);
	// Opening an address never does anything.
	await read(path);
	expect((await ask(`${path}?seal=${seal}`)).status).toBe(200);
	expect(await sam.status("GET", "/lists")).toBe(200);
	expect([await count("suspensions"), await count("safety_log")]).toEqual([0, 0]);
	expect((await ask(path, { form: { seal, reason: "spam" }, headers: ours })).status).toBe(303);
	expect(await count("suspensions")).toBe(1);
});

it("asks again when what it said has changed in the meantime", async () => {
	const { alex, us, sam } = await shared();
	const id = await report(alex, { personId: sam.id, listId: us });
	const path = `/report/${id}/do/rename-list`;
	const seal = sealIn(await read(path));
	await env.DB.prepare("UPDATE lists SET name = 'Fine now' WHERE id = ?").bind(us).run();
	const again = await ask(path, { form: { seal }, headers: ours });
	expect(again.status).toBe(409);
	const text = await again.text();
	expect(text).toContain("Something changed");
	expect(text).toContain("Fine now");
	expect(await env.DB.prepare("SELECT name FROM lists WHERE id = ?").bind(us).first("name")).toBe(
		"Fine now",
	);
	expect((await ask(path, { form: { seal: sealIn(text) }, headers: ours })).status).toBe(303);
});

it("offers only what is on its own list of actions", async () => {
	const { alex, visit } = await shared();
	const id = await report(alex, visit);
	for (const name of ["check-photos", "let-back", "constructor", "__proto__", "nothing"]) {
		expect((await ask(`/report/${id}/do/${name}`)).status).toBe(404);
		expect((await ask(`/photo/${id}/do/${name}`)).status).toBe(404);
	}
	expect((await ask("/report/none/do/close")).status).toBe(409);
	expect((await ask("/report/none")).status).toBe(404);
	expect((await ask(`/report/${id}/do/delete-comment`)).status).toBe(409);
});

it("tells browsers to run nothing, keep nothing and put it in no frame", async () => {
	const { alex, visit } = await shared();
	const id = await report(alex, visit);
	for (const path of ["/", `/report/${id}`, "/nothing", `/report/${id}/do/ban`]) {
		const { headers } = await ask(path);
		const policy = headers.get("Content-Security-Policy") ?? "";
		expect(policy).toMatch(/^default-src 'none'; style-src 'nonce-[\w-]{43}'; /);
		expect(policy).not.toContain("script");
		expect(policy).not.toContain("unsafe");
		expect(policy).toContain(`form-action 'self' ${team}; frame-ancestors 'none'`);
		expect(headers.get("Cache-Control")).toContain("no-store");
		expect(headers.get("X-Frame-Options")).toBe("DENY");
		expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(headers.get("Referrer-Policy")).toBe("same-origin");
	}
});

it("stops counting signatures for one address that never stops asking", async () => {
	const headers = { "CF-Connecting-IP": "flood" };
	const statuses: Array<number> = [];
	for (let turn = 0; turn < 70; turn += 1) {
		statuses.push((await ask("/", { headers })).status);
	}
	expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
	expect(statuses.at(-1)).toBe(404);
});

// What it does.

it("shows words as words, whatever is in them", async () => {
	const { alex, sam, us, visit, comment } = await shared();
	const details = `Look ${nasty} \u202E`;
	const about = [visit, comment, { personId: sam.id }, { personId: sam.id, listId: us }];
	const paths = ["/"];
	for (const one of about) {
		const id = await report(alex, { ...one, details });
		await press(`/report/${id}/do/hold`);
		paths.push(`/report/${id}`, `/report/${id}/held`);
		for (const name of ["delete-comment", "take-out", "rename-list", "suspend", "close"]) {
			paths.push(`/report/${id}/do/${name}`);
		}
	}
	for (const path of paths) {
		const text = await (await ask(path)).text();
		expect(text).not.toMatch(/<script|<img|\u202E/);
		expect(text).not.toContain(`"'>`);
	}
	expect(await read(paths[1] ?? "")).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
});

it("lists what waits, urgent first, and never says who sent it", async () => {
	expect(await read("/")).toContain("Nothing is waiting.");
	const { alex, sam, visit, comment } = await shared();
	const first = await report(alex, comment);
	const urgent = await report(alex, { ...visit, reason: "child_in_danger" });
	const text = await read("/");
	expect(text).toContain("2 waiting");
	expect(text.indexOf(urgent)).toBeLessThan(text.indexOf(first));
	expect(text).toContain("URGENT: a child may be in danger");
	expect(text).toContain("Held by itself, until");
	expect(text.replaceAll(/\s+/g, " ")).toContain("2 reports about this person");
	const page = await read(`/report/${first}`);
	for (const all of [text, page]) {
		expect(all).not.toMatch(/Alex/);
		expect(all).not.toContain(alex.id);
	}
	expect(page).toContain("Unkind or bullying");
	expect(page).toContain("Delete comment");
	expect(page).not.toContain("Take out of lists");
	expect(page).toContain(`href="/person/${sam.id}"`);
});

it("shows a reported photo only after a tap, and only on its own page", async () => {
	const { alex, visit } = await shared();
	const id = await report(alex, visit);
	const page = await read(`/report/${id}`);
	expect(page).not.toContain("<img");
	expect(page).toContain(`href="/report/${id}/photos/0"`);
	expect(await read(`/report/${id}/photos/0`)).toContain(`<img src="/report/${id}/photos/0/file"`);
	const file = `/report/${id}/photos/0/file`;
	const photo = await ask(file, { headers: { "Sec-Fetch-Site": "same-origin" } });
	expect(photo.headers.get("Content-Type")).toBe("image/jpeg");
	expect(photo.headers.get("Cache-Control")).toContain("no-store");
	expect(await photo.text()).toBe("the visit");
	for (const from of ["", "cross-site", "none"]) {
		expect((await ask(file, { headers: { "Sec-Fetch-Site": from } })).status).toBe(404);
	}
	for (const nth of ["1", "-1", "..%2f..", "x"]) {
		expect((await ask(`/report/${id}/photos/${nth}`)).status).toBe(404);
	}
});

it("never offers a photo when a child may be in danger, and gives the steps in order", async () => {
	const { alex, sam, visit } = await shared();
	const other = await report(alex, visit);
	const id = await report(alex, { ...visit, reason: "child_in_danger" });
	const cannotSee = async (which: string) => {
		const text = await read(`/report/${which}`);
		expect(text).not.toMatch(/<img|View photo/);
		expect((await ask(`/report/${which}/photos/0`)).status).toBe(404);
		expect((await ask(`/report/${which}/photos/0/file`, { headers: ours })).status).toBe(404);
		return text;
	};
	const text = await cannotSee(id);
	// The same photo, by way of a report with another reason.
	await cannotSee(other);
	const order = ["call 999 first", "/do/ban", "/do/hold", "National Crime Agency", "reference"].map(
		(words) => text.indexOf(words),
	);
	expect(order).toEqual(order.toSorted((one, two) => one - two));
	expect(order[0]).toBeGreaterThan(0);
	expect(text.indexOf("/do/hold")).toBeLessThan(text.indexOf("/do/close"));
	expect(await read(`/report/${id}/do/close`)).toContain("use hold first");

	expect((await press(`/report/${id}/do/ban`)).to).toBe(`/report/${id}`);
	await press(`/report/${id}/do/hold`);
	expect(await (await env.PHOTOS.get(`held/${id}/reported-p.jpg`))?.text()).toBe("the visit");
	expect((await press(`/report/${id}/do/sent`, { more: "two words" })).status).toBe(409);
	expect((await press(`/report/${id}/do/sent`, { more: "AB-1" })).status).toBe(303);
	expect((await press(`/report/${id}/do/close`)).status).toBe(303);
	const done = await cannotSee(id);
	// It is closed by now, and what is held still says no.
	await cannotSee(other);
	expect(done).toContain("Done: they are banned.");
	expect(done).toContain("AB-1");
	expect((await ask(`/report/${id}/do/release`)).status).toBe(409);
	expect(await sam.status("POST", "/me/delete", {})).toBe(204);
	expect(await cannotSee(id)).toContain("A report whose account is gone");
	expect(await read(`/report/${id}/held`)).toContain("reported-p.jpg");
});

it("does each thing by the same rule as its command, and writes down only what, when and where", async () => {
	const { alex, sam, us, visit, comment } = await shared();
	const said = await report(alex, comment);
	const { question } = await press(`/report/${said}/do/delete-comment`);
	expect(question).toContain("Deletes this comment of Sam");
	expect(await count(`list_comments WHERE author_id = '${sam.id}'`)).toBe(0);
	const named = await report(alex, { personId: sam.id, listId: us });
	await press(`/report/${named}/do/make-private`);
	const seen = await report(alex, { ...visit, reason: "spam" });
	await press(`/report/${seen}/do/suspend`);
	expect(await read("/")).toContain("Suspended or banned");
	await press(`/report/${seen}/do/lift`);
	await press(`/report/${seen}/do/close`);
	expect(await count("reports WHERE handled_at IS NULL")).toBe(0);
	const { results } = await env.DB.prepare("SELECT * FROM safety_log ORDER BY id").all();
	expect(results.map(({ action, about, via }) => [action, about, via])).toEqual([
		["delete-comment", said, "page"],
		["make-private", named, "page"],
		["suspend", seen, "page"],
		["lift", seen, "page"],
		["close", seen, "page"],
	]);
	expect(JSON.stringify(results)).not.toMatch(new RegExp(`Sam|script|${sam.id}`));
	expect(await read(`/report/${seen}`)).toContain("Suspension or ban lifted");
	// It goes with the account, because that promises that nothing stays.
	expect(await sam.status("POST", "/me/delete", {})).toBe(204);
	expect(await count("safety_log")).toBe(0);
});

it("removes a profile photo, and its file only once what is held is copied", async () => {
	const { alex, sam, face } = await shared();
	const id = await report(alex, { personId: sam.id });
	await press(`/report/${id}/do/hold`);
	await env.PHOTOS.delete(`held/${id}/profile.jpg`);
	await env.DB.prepare("UPDATE held_files SET state = 'waiting'").run();
	const broken = {
		...ready,
		PHOTOS: {
			get: async () => {
				throw new Error("no");
			},
			delete: async () => {
				throw new Error("never");
			},
		},
	};
	vi.spyOn(console, "error").mockReturnValue();
	const path = `/report/${id}/do/remove-photo`;
	const form = { seal: sealIn(await read(path)) };
	expect((await ask(path, { form, headers: ours, on: broken })).status).toBe(303);
	const seen = await (await sam.call("GET", "/me")).json<{ photo: string | null }>();
	expect(seen.photo).toBeNull();
	expect(await env.PHOTOS.head(face)).not.toBeNull();
	expect(await count("removed_photos")).toBe(1);
	// The check that runs three times a day.
	await app.scheduled(
		{ cron: "", scheduledTime: Date.now(), noRetry: () => {} },
		ready,
		createExecutionContext(),
	);
	expect(await env.PHOTOS.head(face)).toBeNull();
	expect(await (await env.PHOTOS.get(`held/${id}/profile.jpg`))?.text()).toBe("the face");
	expect(await count("removed_photos")).toBe(0);
	expect(await read(`/report/${id}`)).not.toContain("Remove profile photo");

	const { alex: kim, sam: lee, face: other } = await shared();
	const second = await report(kim, { personId: lee.id });
	await press(`/report/${second}/do/remove-photo`);
	expect(await env.PHOTOS.head(other)).toBeNull();
	expect(await count("reports WHERE handled_at IS NULL")).toBe(0);
});

it("says how many photos a check hid from others, and never offers one", async () => {
	const { alex, sam, visit } = await shared();
	await env.DB.prepare("INSERT INTO photo_checking (only) VALUES (1) ON CONFLICT DO NOTHING").run();
	await env.PHOTOS.put(`people/${sam.id}/visits/v/secret.jpg`, "secret");
	await env.DB.batch([
		env.DB.prepare(
			`UPDATE diary SET body = json_set(body, '$.photos', json('["p.jpg","secret.jpg"]'))
			WHERE person_id = ?`,
		).bind(sam.id),
		env.DB.prepare("DELETE FROM photo_checks WHERE person_id = ?").bind(sam.id),
		...["p.jpg", "secret.jpg"].map((name) =>
			env.DB.prepare(
				"INSERT INTO photo_checks (person_id, visit_id, photo, state) VALUES (?, 'v', ?, ?)",
			).bind(sam.id, name, name === "p.jpg" ? "clear" : "flagged"),
		),
	]);
	const id = await report(alex, visit);
	const page = (await read(`/report/${id}`)).replaceAll(/\s+/g, " ");
	expect(page).toContain("1 more photo of it, which others didn’t see");
	expect(page).toContain("/photos/0");
	expect(page).not.toMatch(/\/photos\/1|secret/);
	expect((await ask(`/report/${id}/photos/1/file`, { headers: ours })).status).toBe(404);
	await press(`/report/${id}/do/hold`);
	expect(await (await env.PHOTOS.get(`held/${id}/reported-secret.jpg`))?.text()).toBe("secret");
	await env.DB.prepare("DELETE FROM photo_checking").run();
});

const state = () =>
	env.DB.prepare("SELECT state FROM photo_checks WHERE id = 'check'").first("state");
it("looks again at a hidden photo, after a tap, and only one that someone asked about", async () => {
	const { alex, sam, visit } = await shared();
	const version = (await env.PHOTOS.head(`people/${sam.id}/visits/v/p.jpg`))?.version ?? "";
	await env.DB.prepare(
		`INSERT INTO photo_checks (id, person_id, visit_id, photo, state, said, version)
		VALUES ('check', ?1, 'v', 'p.jpg', 'flagged', 'adult LIKELY', ?2)
		ON CONFLICT (person_id, visit_id, photo) DO UPDATE SET id = 'check', state = 'flagged',
			said = 'adult LIKELY', version = ?2`,
	)
		.bind(sam.id, version)
		.run();
	for (const path of ["/photo/check", "/photo/check/view", "/photo/check/do/show-photo"]) {
		expect((await ask(path)).status).toBe(404);
	}
	expect(await sam.status("PUT", "/photo-checks/check/asked")).toBe(204);
	// About someone else, so it changes nothing here.
	await report(sam, { personId: alex.id, reason: "child_in_danger" });
	expect(await read("/")).toContain('href="/photo/check"');
	const page = await read("/photo/check");
	expect(page).toContain("adult LIKELY");
	expect(page).not.toContain("<img");
	expect(await read("/photo/check/view")).toContain('<img src="/photo/check/file"');
	expect(await (await ask("/photo/check/file", { headers: ours })).text()).toBe("the visit");

	const urgent = await report(alex, { ...visit, reason: "child_in_danger" });
	const warned = (await read("/photo/check")).replaceAll(/\s+/g, " ");
	expect(warned).not.toMatch(/View photo|show-photo/);
	expect(warned).toContain(`href="/report/${urgent}"`);
	expect(warned).toContain("Look at that report first");
	expect((await ask("/photo/check/view")).status).toBe(404);
	expect((await ask("/photo/check/file", { headers: ours })).status).toBe(404);
	expect((await ask("/photo/check/do/show-photo")).status).toBe(404);
	await press(`/report/${urgent}/do/release`);
	await press(`/report/${urgent}/do/close`);

	expect((await press("/photo/check/do/keep-hidden")).to).toBe("/");
	expect(await state()).toBe("flagged");

	// The decision is a link, and can be changed as often as we like.
	const home = await read("/");
	expect(home).toContain('<a href="/photo/check">Photo kept hidden</a>');
	expect(home).not.toContain("Hidden photos to look at again");
	const decided = await read("/photo/check");
	expect(decided).toContain("Decided");
	expect(decided).toContain("/do/show-photo");
	expect(decided).not.toContain("/do/keep-hidden");
	expect(await read("/photo/check/view")).toContain('<img src="/photo/check/file"');
	await press("/photo/check/do/show-photo");
	expect(await state()).toBe("clear");
	expect(await read("/photo/check")).not.toContain("/do/show-photo");
	await press("/photo/check/do/hide-photo");
	expect(await state()).toBe("flagged");
	expect(await sam.status("PUT", "/photo-checks/check/asked")).toBe(404);
});

it("suspends, bans and lets back the author of a hidden photo from its own page", async () => {
	const { sam } = await shared();
	await env.DB.prepare(
		`INSERT INTO photo_checks (id, person_id, visit_id, photo, state, asked_at)
		VALUES ('author', ?1, 'v', 'p.jpg', 'flagged', 1) ON CONFLICT (person_id, visit_id, photo)
			DO UPDATE SET id = 'author', state = 'flagged', asked_at = 1`,
	)
		.bind(sam.id)
		.run();
	const suspended = await press("/photo/author/do/suspend");
	expect(suspended.question).toContain("Suspends");
	expect(suspended.to).toBe("/photo/author");
	expect(await count(`suspensions WHERE person_id = '${sam.id}' AND for_good = 0`)).toBe(1);
	const page = await read("/photo/author");
	expect(page).toContain("/do/ban");
	expect(page).toContain("/do/lift");
	expect(page).not.toContain("/do/suspend");
	await press("/photo/author/do/ban");
	expect(await count(`suspensions WHERE person_id = '${sam.id}' AND for_good = 1`)).toBe(1);
	const home = await read("/");
	expect(home).toContain(`<a href="/person/${sam.id}"`);
	expect(home).toContain('<a href="/photo/author">Banned</a>');
	expect(home).not.toContain("/report/author");
	await press("/photo/author/do/lift");
	expect(await count("suspensions")).toBe(0);
	expect((await read("/photo/author")).replaceAll(/\s+/g, " ")).toContain(
		"Suspension or ban lifted",
	);
	expect(await count(`safety_log WHERE about = '${sam.id}'`)).toBe(0);
	expect((await ask("/photo/author/do/close")).status).toBe(404);
});

it("suspends, bans and lets back anyone, whether they were reported or not", async () => {
	const { sam } = await shared();
	const mia = await person("Mia Unlikely");
	// The newest come first, and the other tests left a crowd.
	await env.DB.prepare("UPDATE people SET created_at = created_at + 60 WHERE id IN (?, ?)")
		.bind(mia.id, sam.id)
		.run();
	expect(await read("/")).toContain('href="/people"');
	const all = await read("/people");
	expect(all).toContain(`href="/person/${mia.id}"`);
	expect(all).toContain(`href="/person/${sam.id}"`);
	const look = (name: string) => ask("/people", { form: { name }, headers: ours });
	const found = await (await look(" unlikely ")).text();
	expect(found).toContain(`href="/person/${mia.id}"`);
	expect(found).not.toContain(sam.id);
	expect(await (await look("%")).text()).toContain("Nobody here has that name or code.");
	const odd = await (await look(nasty)).text();
	expect(odd).toContain(`href="/person/${sam.id}"`);
	expect(odd).not.toContain("<script");
	// A name in an address would stay in Cloudflare's records.
	expect(await read("/people?name=unlikely")).toContain(sam.id);
	expect((await ask("/people", { form: { name: "x" } })).status).toBe(403);

	const path = `/person/${mia.id}`;
	expect(await read(path)).not.toContain("/do/lift");
	expect((await press(`${path}/do/suspend`)).to).toBe(path);
	expect(await count(`suspensions WHERE person_id = '${mia.id}' AND for_good = 0`)).toBe(1);
	expect(await read("/")).toContain(`<a href="${path}"`);
	expect(await read(path)).toContain("Unsuspend<");
	await press(`${path}/do/ban`);
	expect(await count(`suspensions WHERE person_id = '${mia.id}' AND for_good = 1`)).toBe(1);
	expect(await read(path)).toContain("Unban<");
	expect((await press(`${path}/do/lift`)).question).toContain("<h1>Unban?</h1>");
	expect(await count("suspensions")).toBe(0);
	// What we did, and never to whom.
	const { results } = await env.DB.prepare(
		"SELECT action, about FROM safety_log ORDER BY id",
	).all();
	expect(results).toEqual(["suspend", "ban", "lift"].map((action) => ({ action, about: null })));
	for (const wrong of [`${path}/do/close`, `${path}/do/show-photo`, "/person/none"]) {
		expect((await ask(wrong)).status).toBe(404);
	}
	expect((await ask("/person/none/do/ban")).status).toBe(409);
	await isHidden(await ask("/people", { note: null }));
	await isHidden(await ask(path, { note: null }));
});

const inCrowd = async (go: string) =>
	(await ask("/people", { form: { name: "crowd", go }, headers: ours })).text();
const idsIn = (page: string) => [...page.matchAll(/href="\/person\/([^"]+)"/g)].map(([, id]) => id);
const crowd = (from: number, to: number) =>
	Array.from({ length: from - to + 1 }, (_, i) => `crowd-${from - i}`);
const plain = (page: string) => page.replaceAll(/<[^>]*>/g, " ").replaceAll(/\s+/g, " ");
it("shows 25 people at a time, also of those who were reported, suspended or banned", async () => {
	await env.DB.prepare(
		`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60)
		INSERT INTO people (id, name, created_at) SELECT 'crowd-' || i, 'Crowd ' || i, 9000000000 + i FROM n`,
	).run();
	await env.DB.prepare(
		`INSERT INTO suspensions (person_id, for_good)
		SELECT id, id = 'crowd-60' FROM people WHERE id IN ('crowd-60', 'crowd-59', 'crowd-1')`,
	).run();
	const first = await read("/people");
	expect(idsIn(first)).toEqual(crowd(60, 36));
	expect(plain(first)).toContain("1 to 25 of");
	expect(first).toContain('href="/people?show=everyone&page=2"');
	expect(first).not.toContain("Previous");
	expect(idsIn(await read("/people?show=everyone&page=2"))).toEqual(crowd(35, 11));

	expect(idsIn(await read("/people?show=suspended"))).toEqual(["crowd-59", "crowd-1"]);
	expect(idsIn(await read("/people?show=banned"))).toEqual(["crowd-60"]);
	expect(plain(await read("/people?show=banned"))).toMatch(/Suspended 2 Banned 1/);
	const { alex, visit } = await shared();
	await report(alex, visit);
	expect(idsIn(await read("/people?show=reported"))).toEqual([visit.personId]);

	// A name goes along to the next page and to each filter, and never into the address.
	const last = await inCrowd("everyone 3");
	expect(idsIn(last)).toEqual(crowd(10, 1));
	expect(plain(last)).toContain("51 to 60 of 60");
	expect(last).not.toContain("?show=");
	expect(last).toContain('value="everyone 2"');
	expect(last).not.toContain(">Next<");
	expect(idsIn(await inCrowd("suspended 1"))).toEqual(["crowd-59", "crowd-1"]);

	for (const odd of ["-4", "0", "x", "1e99", "1.5"]) {
		expect((await ask(`/people?show=nothing&page=${odd}`)).status).toBe(200);
	}
	expect(idsIn(await inCrowd("everyone 99"))).toEqual(crowd(10, 1));
	await env.DB.prepare("DELETE FROM people WHERE id LIKE 'crowd-%'").run();
});

it("leads from a report to the person, and from the person to their reports", async () => {
	const { alex, sam, visit } = await shared();
	const id = await report(alex, visit);
	expect(await read(`/report/${id}`)).toContain(`href="/person/${sam.id}"`);
	const page = await read(`/person/${sam.id}`);
	expect(page).toContain(`href="/report/${id}"`);
	expect(page).not.toContain(alex.id);
});

it("puts a link in our emails only once the page is set up", async () => {
	const { alex, sam, visit } = await shared();
	await report(alex, visit);
	expect(JSON.stringify(mail.mock.calls)).not.toContain("https://");
	mail.mockClear();
	const id = crypto.randomUUID();
	const send = (on: object, which: string, reason: string) =>
		app.request(
			`/reports/${which}`,
			{
				method: "PUT",
				headers: { Authorization: `Bearer ${alex.key}` },
				body: JSON.stringify({ personId: sam.id, reason }),
			},
			on,
			createExecutionContext(),
		);
	expect((await send(ready, id, "child_in_danger")).status).toBe(204);
	expect(JSON.stringify(mail.mock.calls)).toContain(`${host}/report/${id}`);
	mail.mockClear();
	const { alex: kim } = await shared();
	expect(
		(
			await app.request(
				`/reports/${crypto.randomUUID()}`,
				{
					method: "PUT",
					headers: { Authorization: `Bearer ${kim.key}` },
					body: JSON.stringify({ personId: sam.id, reason: "spam" }),
				},
				{ ...ready, ACCESS_APP: undefined },
				createExecutionContext(),
			)
		).status,
	).toBe(204);
	expect(mail).toHaveBeenCalledOnce();
	expect(JSON.stringify(mail.mock.calls)).not.toContain("https://");
});

it("forgets what we did after a year", async () => {
	await env.DB.prepare(
		`INSERT INTO safety_log (action, about, via, done_at) VALUES
		('close', 'old', 'page', unixepoch('now', '-366 days')), ('close', 'new', 'page', unixepoch())`,
	).run();
	await app.scheduled(
		{ cron: "", scheduledTime: Date.now(), noRetry: () => {} },
		testEnv,
		createExecutionContext(),
	);
	const { results } = await env.DB.prepare("SELECT about FROM safety_log").all();
	expect(results).toEqual([{ about: "new" }]);
});

it("shows how we are doing, and switches off what costs money", async () => {
	await env.DB.batch(
		["voice_counts", "photo_check_counts", "switched_off", "photo_checking"].map((table) =>
			env.DB.prepare(`DELETE FROM ${table}`),
		),
	);
	const { alex } = await shared();
	const today = new Date().toISOString().slice(0, 10);
	await env.DB.batch([
		env.DB.prepare("INSERT INTO photo_check_counts VALUES (?, 812)").bind(today.slice(0, 7)),
		// Alex's own number is nobody's business here.
		env.DB.prepare(
			"INSERT INTO voice_counts VALUES (NULL, ?1, 43), (NULL, ?2, 8400000), (?3, ?1, 7)",
		).bind(today, today.slice(0, 7), alex.id),
	]);
	const on = {
		...ready,
		PHOTO_CHECKS_A_MONTH: "5000",
		VOICE_A_DAY_EACH: "20",
		VOICE_A_DAY_IN_ALL: "1000",
		VOICE_DOLLARS_A_MONTH: "10",
		ORDER_A_DAY_EACH: "0",
	};
	const health = async (more: object = {}) =>
		plain(await (await ask("/health", { on: { ...on, ...more } })).text());
	const text = await health();
	expect(text).toContain("812 of 5,000 this month");
	expect(text).toContain("43 of 1,000 today");
	expect(text).toContain("$8.40 of $10.00 this month");
	expect(text).toContain("The server has no key to read this yet");
	expect(text).toMatch(/What should I order\?: off It has no limits yet/);
	expect(await read("/")).toContain('href="/health"');

	const isOn = async () => (await app.request("/voice", {}, on)).json();
	expect(await isOn()).toEqual({ on: true });
	const { question, to } = await press("/switch/off/do/voice");
	expect(question).toContain("<h1>Turn off voice?</h1>");
	expect(question).toContain("Stops logging by voice for everyone");
	expect(to).toBe("/health");
	expect(await isOn()).toEqual({ on: false });
	expect(await health()).toContain("Voice: off");
	expect(await read("/")).toContain("Voice turned off");
	await press("/switch/on/do/voice");
	expect(await isOn()).toEqual({ on: true });
	await press("/switch/on/do/check-photos");
	expect(await count("photo_checking")).toBe(1);
	await press("/switch/off/do/check-photos");
	expect(await count("photo_checking")).toBe(0);
	for (const wrong of ["/switch/maybe/do/voice", "/switch/on/do/ban"]) {
		expect((await ask(wrong)).status).not.toBe(200);
	}
	expect(plain(await read("/services"))).toContain("Google Cloud Vision");
});

it("switches surprise dinners off and on, unless the settings have them off", async () => {
	await env.DB.prepare("DELETE FROM switched_off").run();
	const { alex } = await shared();
	const dinner = {
		guest: "Ana",
		place: { name: "Noodle Yard" },
		on: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
		at: "19:30",
		meet: "home",
		clues: ["Bring an appetite", "", ""],
		extra: "",
	};
	const planned = await alex.call("POST", "/surprises", dinner);
	const { code } = await planned.json<{ code: string }>();
	const look = async () => (await request("POST", "/surprises/look", undefined, { code })).status;
	const health = async (more: object = {}) =>
		(await ask("/health", { on: { ...ready, ...more } })).text();
	expect(plain(await health())).toContain("Surprise dinner: on");
	expect(await look()).toBe(200);

	const off = await press("/switch/off/do/surprises");
	expect(off.question).toContain("<h1>Turn off surprise dinner?</h1>");
	expect(plain(off.question)).toContain(
		"People can’t plan one, and links already sent stop working. Nothing is deleted, and turning it on again brings back every dinner that isn’t over.",
	);
	expect(off.to).toBe("/health");
	expect(await look()).toBe(404);
	expect((await alex.call("POST", "/surprises", dinner)).status).toBe(404);
	expect(plain(await health())).toContain("Surprise dinner: off");
	expect(await read("/")).toContain("Surprise dinner turned off");

	const on = await press("/switch/on/do/surprises");
	expect(plain(on.question)).toContain("Links already sent work again.");
	expect(await look()).toBe(200);
	expect(await read("/")).toContain("Surprise dinner turned on");
	expect((await ask("/switch/on/do/surprises")).status).toBe(409);

	const without = await health({ SURPRISES: "off" });
	expect(plain(without)).toContain("Surprise dinner: off It’s off in the settings");
	expect(without).not.toContain("/do/surprises");
});

let requests = 6200;
const usedToday = () =>
	Response.json({
		data: {
			viewer: {
				accounts: [
					{
						requests: [{ sum: { requests } }],
						ours: [{ sum: { errors: 3 } }],
						rows: [],
						files: [
							{ max: { payloadSize: 2e9, metadataSize: 0 } },
							{ max: { payloadSize: 1e8, metadataSize: 0 } },
						],
					},
				],
			},
		},
	});

it("shows how much of Cloudflare's free limits is used, and carries on without an answer", async () => {
	const keyed = { ...ready, USAGE_KEY: "a-secret", USAGE_ACCOUNT: "an-account" };
	const sent = vi.fn<(init: RequestInit | undefined) => void>();
	let answer = usedToday;
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		if (String(input) !== "https://api.cloudflare.com/client/v4/graphql") {
			return Response.json(keys);
		}
		sent(init);
		return answer();
	});
	const health = async () => {
		const page = await (await ask("/health", { on: keyed })).text();
		expect(page).not.toContain("a-secret");
		return plain(page);
	};
	const text = await health();
	expect(text).toContain("6,200 of 100,000 today");
	expect(text).toContain("0 of 5,000,000 today");
	expect(text).toContain("2.1 of 10 GB");
	expect(text).toContain("Server errors today 3");
	expect(sent).toHaveBeenCalledWith(
		expect.objectContaining({
			headers: expect.objectContaining({ Authorization: "Bearer a-secret" }),
			redirect: "manual",
		}),
	);
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	for (const wrong of [
		() => Response.json({ data: null, errors: [{ message: "no" }] }),
		() => new Response("busy", { status: 503 }),
	]) {
		answer = wrong;
		expect(await health()).toContain("Cloudflare didn’t answer");
	}
});

/** The job that runs every minute. */
const minute = () =>
	app.scheduled(
		{ cron: "* * * * *", scheduledTime: Date.now(), noRetry: () => {} },
		ready,
		createExecutionContext(),
	);

it("asks why someone is stopped, and lets them share again once the time is over", async () => {
	const { sam } = await shared();
	const path = `/person/${sam.id}`;
	const row = () =>
		env.DB.prepare(
			"SELECT for_good, reason, note, until - unixepoch() AS left FROM suspensions WHERE person_id = ?",
		)
			.bind(sam.id)
			.first();
	const { question } = await press(`${path}/do/suspend`, { reason: "nothing we offer" });
	expect(question).toContain("Private note");
	expect(await row()).toBeNull();
	await press(`${path}/do/suspend`, { days: "-5" });
	expect(await row()).toBeNull();
	await press(`${path}/do/suspend`, { reason: "unkind", days: "7", note: ` Twice. ${nasty} ` });
	expect(await row()).toMatchObject({ for_good: 0, reason: "unkind", note: `Twice. ${nasty}` });
	expect(Number((await row())?.left)).toBeGreaterThan(7 * 86_400 - 60);
	const page = await read(path);
	expect(page).toContain("Unkind or bullying");
	expect(page).toContain("Twice. &lt;script&gt;");
	expect(page).not.toContain("<script");
	// They hear that they are suspended, and nothing of what we wrote.
	const mine = await (await sam.call("GET", "/me")).text();
	expect(mine).toContain('"suspended":"suspended"');
	expect(mine).not.toContain("Twice");

	await minute();
	expect(await row()).not.toBeNull();
	await env.DB.prepare("UPDATE suspensions SET until = unixepoch() - 1").run();
	await minute();
	expect(await row()).toBeNull();

	// A ban has no end, and keeps what was said before if nothing new is.
	await press(`${path}/do/suspend`, { reason: "unkind", days: "7", note: "First" });
	expect((await read(`${path}/do/ban`)).includes('name="days"')).toBe(false);
	await press(`${path}/do/ban`, { reason: "other", days: "7" });
	expect(await row()).toEqual({ for_good: 1, reason: "other", note: "First", left: null });
	await env.DB.prepare("DELETE FROM suspensions").run();
});

it("lets back a banned sign-in whose account was deleted, and writes down nothing about it", async () => {
	await env.DB.prepare("DELETE FROM banned_sign_ins").run();
	expect(await read("/banned")).toContain("There are none.");
	expect(await read("/people?show=banned")).toContain('href="/banned"');
	// Two ways to sign in, of one account.
	await env.DB.prepare(
		`INSERT INTO banned_sign_ins (hash, code, reason)
		VALUES ('abc123', 'K7F29QD4', 'spam'), ('def456', 'K7F29QD4', 'spam')`,
	).run();
	expect(plain(await read("/banned"))).toMatch(/K7F2-9QD4 Spam or made up, deleted/);
	expect(await read("/banned")).not.toContain("def456");
	expect(await read("/banned")).toContain('href="/banned/abc123/do/let-back"');
	const { question, to } = await press("/banned/abc123/do/let-back");
	expect(question).toContain("<h1>Unban?</h1>");
	expect(to).toBe("/banned");
	expect(await count("banned_sign_ins")).toBe(0);
	const { results } = await env.DB.prepare("SELECT action, about FROM safety_log").all();
	expect(results).toEqual([{ action: "let-back", about: null }]);
	expect((await ask("/banned/abc123/do/let-back")).status).toBe(409);
	expect((await ask("/banned/abc123/do/ban")).status).toBe(404);
});

it("shows a public list as a stranger sees it, and makes it private or renames it", async () => {
	await env.DB.prepare("UPDATE lists SET audience = 'me'").run();
	const { alex, sam, us, visit } = await shared();
	const hidden = await sam.make("Hidden from everyone");
	expect(await read("/lists")).toContain("There are none.");
	expect((await ask(`/list/${us}`)).status).toBe(404);
	await env.DB.prepare("UPDATE lists SET audience = 'public' WHERE id = ?").bind(us).run();
	await report(alex, visit);

	const lists = await read("/lists");
	expect(lists).toContain(`href="/list/${us}"`);
	expect(lists).not.toContain(hidden);
	expect(plain(lists)).toContain("1 visit");
	expect(plain(lists)).toContain("1 report");
	const find = async (name: string) =>
		(await ask("/lists", { form: { name }, headers: ours })).text();
	expect(await find("sam")).toContain(us);
	expect(await find("nothing like it")).toContain("No public list or owner");

	const path = `/list/${us}`;
	const page = await read(path);
	expect(page).toContain("Place &lt;script&gt;");
	expect(page).toContain("December 2026");
	expect(page).not.toMatch(/<script|<img/);
	expect(page).toContain("Open reports");
	const photo = `${path}/photo/${sam.id}/v/0`;
	expect(page).toContain(`href="${photo}"`);
	expect(await read(photo)).toContain(`src="${photo}/file"`);
	const file = async (headers: Record<string, string> = { "Sec-Fetch-Site": "same-origin" }) =>
		ask(`${photo}/file`, { headers });
	expect(await (await file()).text()).toBe("the visit");
	expect((await file({})).status).toBe(404);
	expect((await ask(`${path}/photo/${sam.id}/v/1`)).status).toBe(404);
	expect((await ask(`/list/${hidden}/photo/${sam.id}/v/0`)).status).toBe(404);

	// A phone can send a month that there isn't.
	await env.DB.prepare(
		"UPDATE diary SET body = json_set(body, '$.visitedOn', '2026-13-20') WHERE person_id = ?",
	)
		.bind(sam.id)
		.run();
	expect((await ask(path)).status).toBe(200);

	// Where a child may be in danger, no photo of theirs may be opened.
	await env.DB.prepare("UPDATE reports SET reason = 'child_in_danger'").run();
	expect(await read(path)).not.toContain(photo);
	expect((await file()).status).toBe(404);
	await env.DB.prepare("UPDATE reports SET reason = 'unkind'").run();

	await press(`${path}/do/list-name`);
	expect(await read(path)).toContain("<bdi>List</bdi>");
	const { question, to } = await press(`${path}/do/list-private`);
	expect(question).toContain("nobody else can open it");
	expect(to).toBe("/lists");
	expect((await ask(path)).status).toBe(404);
	expect((await ask(`/list/${hidden}/do/list-private`)).status).toBe(409);
	expect(await count(`lists WHERE id = '${us}' AND audience = 'me'`)).toBe(1);
	const { results } = await env.DB.prepare("SELECT about FROM safety_log").all();
	expect(results).toEqual([{ about: null }, { about: null }]);
	expect(await count("reports WHERE handled_at IS NULL")).toBe(1);
});

const run = async (cron: string, scheduledTime: number) =>
	app.scheduled({ cron, scheduledTime, noRetry: () => {} }, ready, createExecutionContext());

it("says what waits, what is late, and which notifications weren't sent", async () => {
	for (const table of ["reports", "photo_checks", "job_runs", "notice_problems"]) {
		await env.DB.prepare(`DELETE FROM ${table}`).run();
	}
	const { alex, visit } = await shared();
	let ranAt = new Date().toISOString();
	const asked = vi.fn<(address: string) => void>();
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const address = String(input);
		if (!address.startsWith("https://api.github.com/")) {
			return Response.json(keys);
		}
		asked(address);
		return address.includes("places")
			? new Response("no", { status: 500 })
			: Response.json({ workflow_runs: [{ updated_at: ranAt }] });
	});
	const calm = plain(await read("/health"));
	expect(calm).toContain("Open reports None");
	expect(calm).toMatch(
		/Database backup 0 minutes ago Copies every account.* UK places update GitHub names none Fetches/,
	);
	expect(calm).not.toMatch(/ago Late/);
	expect(asked).toHaveBeenCalledTimes(2);

	await run("* * * * *", Date.UTC(2026, 0, 1, 0, 11));
	expect(await count("job_runs")).toBe(0);
	await run("* * * * *", Date.UTC(2026, 0, 1, 0, 10));
	await run("", Date.now());
	expect(await count("job_runs")).toBe(2);

	await report(alex, visit);
	await env.DB.batch([
		env.DB.prepare("UPDATE reports SET created_at = unixepoch('now', '-4 days')"),
		env.DB.prepare("UPDATE job_runs SET ok_at = unixepoch('now', '-11 hours')"),
	]);
	await countProblem(env.DB, new Error("Apple refused a notification: BadTopic"));
	await countProblem(env.DB, new Error("Apple refused a notification: BadTopic"));
	await countProblem(env.DB, new Error(`fetch failed for ${"a".repeat(64)}`));
	ranAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
	const busy = plain(await read("/health"));
	expect(busy).toContain("Open reports 1, oldest 4 days ago Answer soon");
	expect(busy).toContain("Database backup 2 days ago Late Copies every");
	expect(busy.match(/11 hours ago Late/g)).toHaveLength(2);
	expect(busy).toContain("Notifications not sent in 7 days 3");
	expect(busy).toContain("Why BadTopic, Not sent");
});

it("emails us once when most of a free limit is used, and again if that failed", async () => {
	await env.DB.prepare("DELETE FROM usage_alarms").run();
	const keyed = { ...ready, USAGE_KEY: "a-secret", USAGE_ACCOUNT: "an-account" };
	vi.spyOn(globalThis, "fetch").mockImplementation(async () => usedToday());
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	mail.mockReset().mockResolvedValue({ messageId: "m" });
	await tellOfUsage(keyed);
	expect(mail).not.toHaveBeenCalled();
	requests = 80_000;
	mail.mockRejectedValueOnce(new Error("no"));
	await tellOfUsage(keyed);
	await tellOfUsage(keyed);
	await tellOfUsage(keyed);
	expect(mail).toHaveBeenCalledTimes(2);
	expect(mail).toHaveBeenLastCalledWith(
		expect.objectContaining({ subject: "80% of a free Cloudflare limit is used" }),
	);
	requests = 6200;
	await tellOfUsage(ready);
	expect(mail).toHaveBeenCalledTimes(2);
});

const codeOf = async (who: Person) => {
	const { code } = await (await who.call("GET", "/me")).json<{ code: string }>();
	expect(code).toMatch(/^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/);
	return code;
};
const peopleWith = async (name: string) =>
	(await ask("/people", { form: { name }, headers: ours })).text();

it("tells two people with the same name apart by their codes", async () => {
	// The tests before this one can use up all that the page takes in a minute.
	vi.spyOn(env.CHANGE_LIMIT, "limit").mockResolvedValue({ success: true });
	const [one, other] = [await person("Robin Twin"), await person("Robin Twin")];
	const [code, otherCode] = [await codeOf(one), await codeOf(other)];
	expect(code).not.toBe(otherCode);
	const both = await peopleWith("robin twin");
	expect(both).toContain(code);
	expect(both).toContain(otherCode);
	for (const typed of [code, code.toLowerCase(), code.replace("-", " ")]) {
		const found = await peopleWith(typed);
		expect(found).toContain(`/person/${one.id}`);
		expect(found).not.toContain(`/person/${other.id}`);
	}
	expect(await read(`/person/${one.id}`)).toContain(code);
	expect(await read(`/person/${one.id}/do/ban`)).toContain(`Bans Robin Twin (${code}, joined `);

	// Nobody can take someone else's, not even by mistake.
	await expect(
		env.DB.prepare("UPDATE people SET code = (SELECT code FROM people WHERE id = ?) WHERE id = ?")
			.bind(one.id, other.id)
			.run(),
	).rejects.toThrow("UNIQUE");
	await env.DB.prepare("INSERT INTO people (id) SELECT 'many-' || value FROM json_each(?)")
		.bind(JSON.stringify(Array.from({ length: 2000 }, (_, index) => index)))
		.run();
	expect(await count("people WHERE code IS NULL OR length(code) <> 8")).toBe(0);
	await env.DB.prepare("DELETE FROM people WHERE id LIKE 'many-%'").run();
});

const versionsShown = async () => plain(await read("/health")).split("App versions ")[1] ?? "";
it("counts the devices on each version of the app", async () => {
	const robin = await person("Robin Versions");
	await env.DB.prepare(
		"UPDATE sessions SET app_version = NULL, last_used_at = unixepoch() - 86400 * 31",
	).run();
	const use = (version: string) =>
		request("GET", "/me", robin.key, undefined, { "App-Version": version });
	await use("1.34.1");
	expect(await versionsShown()).toContain("1.34.1 1 device");
	// It keeps the latest one, and nothing that isn't a version.
	await use("1.37.0");
	await use("<b>1.0</b>");
	await use("");
	expect(await versionsShown()).toMatch(/ 1\.37\.0 1 device Limits we set/);
	await env.DB.prepare(
		`INSERT INTO sessions (key_hash, person_id, app_version)
		VALUES ('v1', ?1, '1.9.0'), ('v2', ?1, '1.10.0'), ('v3', ?1, NULL)`,
	)
		.bind(robin.id)
		.run();
	expect(await versionsShown()).toMatch(/1\.37\.0 .* 1\.10\.0 .* 1\.9\.0 .* Not known 1 device/);
});

it("shows Metrics to the owner, and nobody's name", async () => {
	await person("Quentin");
	const page = await read("/metrics");
	expect(page).toContain("came back this week");
	expect(page).toContain('href="/metrics/voice?weeks=8"');
	expect(page).not.toContain("Quentin");
	expect(page).not.toMatch(/<script|\sstyle=|NaN|undefined/);
	for (const path of ["/metrics?weeks=26", "/metrics?weeks=52", "/metrics?weeks=x"]) {
		expect(await read(path)).not.toMatch(/NaN|undefined/);
	}
	for (const what of ["joined", "logged", "visits", "sharing", "voice", "order", "deleted"]) {
		expect(await read(`/metrics/${what}?weeks=52`)).not.toMatch(/NaN|undefined/);
	}
	expect((await ask("/metrics/names")).status).toBe(404);
	expect((await ask("/metrics", { note: null })).status).toBe(404);
});
