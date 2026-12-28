import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import settings from "../cloudflare.config.ts?raw";
import app from "../src/index.ts";
import { newKey } from "../src/keys.ts";
import type { Invitation } from "../src/surprises.ts";
import { person, request, testEnv } from "./people.ts";
import type { Person } from "./people.ts";

const place = {
	name: "Noodle Yard",
	address: "14 Lantern Street, Manchester",
	kind: "Restaurant",
	overtureId: "0f3a-secret",
	position: { longitude: -2.2371, latitude: 53.4794 },
};
const dinner = {
	guest: "Ana",
	place,
	on: "2027-02-13",
	at: "19:30",
	meet: "Piccadilly Gardens",
	clues: ["You’ll need both hands", "Don’t wear white", "It’s loud, in a good way"],
	extra: "The broth takes two days",
};

/** Only the clock stands still. Everything else goes on as it does. */
const at = (time: string) => vi.setSystemTime(new Date(time));
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	at("2027-02-10T12:00:00Z");
	Object.assign(testEnv, { SURPRISES: "on" });
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** The database has a clock of its own, so a session has to be new in both. */
async function someone(name: string) {
	const who = await person(name);
	await env.DB.prepare("UPDATE sessions SET last_used_at = 1800000000 WHERE person_id = ?")
		.bind(who.id)
		.run();
	return who;
}
const plan = async (who: Person, more: object = {}) => {
	const response = await who.call("POST", "/surprises", { ...dinner, ...more });
	expect(response.status).toBe(201);
	return response.json<{ id: string; code: string }>();
};
const look = (code: unknown, more: object = {}) =>
	request("POST", "/surprises/look", undefined, { code, ...more });
const see = async (code: string, more: object = {}) => {
	const response = await look(code, more);
	expect(response.status).toBe(200);
	return response.json<Invitation>();
};
const guess = (code: string, text: unknown) =>
	request("POST", "/surprises/guess", undefined, { code, text });
const answerOf = async (response: Response) => [response.status, await response.json()];
type Mine = typeof dinner & { id: string; ends: string; guesses: Array<object> };
const mine = async (who: Person) =>
	(await (await who.call("GET", "/surprises")).json<{ surprises: Array<Mine> }>()).surprises;

/** Every word that would give the place away. */
const secrets = ["Noodle", "Lantern", "Manchester", "Restaurant", "0f3a", "2.2371", "53.4794"];
/** Everything a guest can get at this moment, headers and mistakes too. */
async function everyAnswer(code: string) {
	const asked = await Promise.all([
		look(code),
		look(code, { inApp: true }),
		look(`${code}x`),
		look(undefined),
		request("POST", "/surprises/look"),
		request("GET", `/surprises/${code}`),
		request("GET", "/surprises/look"),
		request("GET", "/surprises"),
		request("GET", "/surprise"),
		request("GET", `/surprise?code=${code}`),
		request("GET", "/surprise", undefined, undefined, { "User-Agent": "WhatsApp/2.23" }),
		guess(code, ""),
		guess(code, "x".repeat(41)),
		guess(code, 7),
		guess(code, "x".repeat(2000)),
	]);
	// Until each clue has its guess, and once more.
	for (let count = 0; count < 4; count += 1) {
		asked.push(await guess(code, "Pizza"));
	}
	const texts = await Promise.all(
		asked.map(async (response) => JSON.stringify([...response.headers]) + (await response.text())),
	);
	// The page holds every drawing, whatever the place is. See "says nothing of any dinner".
	return texts.map((text) => (text.includes("<!DOCTYPE html>") ? withoutDrawings(text) : text));
}
const withoutDrawings = (html: string) =>
	html.replaceAll(/(?:id="|#)food-[\w-]+/g, "").replace(/const kinds = \[.*?\]/, "");

const minuteBefore = (time: string) => new Date(Date.parse(time) - 60_000).toISOString();
const secondBefore = (time: string) => new Date(Date.parse(time) - 1000).toISOString();
it.each([
	["in winter", "2027-02-13", "2027-02-10T12:00:00Z", "2027-02-13T19:30:00Z"],
	["over the start of summer time", "2027-03-28", "2027-03-24T12:00:00Z", "2027-03-28T18:30:00Z"],
	["over the end of summer time", "2027-10-31", "2027-10-28T12:00:00Z", "2027-10-31T19:30:00Z"],
])(
	"never tells a guest the place, its address or its kind before dinner time, %s",
	async (_, on, planned, starts) => {
		at(planned);
		const sam = await someone("Sam");
		const { code } = await plan(sam, { on });
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const hourBefore = new Date(Date.parse(starts) - 3_600_000).toISOString();
		for (const time of [planned, hourBefore, minuteBefore(starts), secondBefore(starts)]) {
			at(time);
			for (const text of await everyAnswer(code)) {
				for (const secret of secrets) {
					expect(text, `at ${time}`).not.toContain(secret);
				}
			}
			expect(await see(code)).not.toHaveProperty("place");
		}

		// Nor when something breaks, in the answer or in a log.
		const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
			vi.spyOn(console, level).mockImplementation(() => undefined),
		);
		const broken = vi.spyOn(testEnv.DB, "prepare").mockImplementation(() => {
			throw new Error(JSON.stringify(place));
		});
		for (const response of [await look(code), await guess(code, "Pizza")]) {
			expect(await answerOf(response)).toEqual([500, { error: "server_error" }]);
		}
		for (const log of logs) {
			expect(log).not.toHaveBeenCalled();
		}
		broken.mockRestore();

		at(starts);
		expect((await see(code)).place).toEqual(place);
	},
);

it("gives the guest each thing by name, and nothing else", async () => {
	const { code } = await plan(await someone("Sam"));
	expect(await see(code)).toEqual({
		guest: "Ana",
		from: "Sam",
		on: "2027-02-13",
		at: "19:30",
		meet: "Piccadilly Gardens",
		startsAt: "2027-02-13T19:30:00.000Z",
		ends: "2027-02-20T19:30:00.000Z",
		clues: [
			{ text: "You’ll need both hands" },
			{ opensAt: "2027-02-11T09:00:00.000Z" },
			{ opensAt: "2027-02-12T09:00:00.000Z" },
		],
		hasExtra: true,
		guesses: [],
		mayGuess: true,
	});
	expect((await see(code, { inApp: true })).extra).toBe("The broth takes two days");
	expect(await see(code, { inApp: "yes" })).not.toHaveProperty("extra");
});

it("opens a clue a day, and leaves out empty ones", async () => {
	const sam = await someone("Sam");
	const { code } = await plan(sam);
	const words = async () =>
		(await see(code)).clues.map((clue) => ("text" in clue ? clue.text : "sealed"));
	at("2027-02-11T08:59:59Z");
	expect(await words()).toEqual([dinner.clues[0], "sealed", "sealed"]);
	at("2027-02-11T09:00:00Z");
	expect(await words()).toEqual([dinner.clues[0], dinner.clues[1], "sealed"]);
	at("2027-02-12T09:00:00Z");
	expect(await words()).toEqual(dinner.clues);
	// Made too late for a clue a day, so all of them are open at once.
	const late = await plan(sam, { clues: ["One", "", "Three"], extra: "" });
	const seen = await see(late.code);
	expect(seen.clues).toEqual([{ text: "One" }, { text: "Three" }]);
	expect(seen.hasExtra).toBe(false);
});

it("takes one guess for each open clue, which nobody can change", async () => {
	const sam = await someone("Sam");
	const { id, code } = await plan(sam);
	const first = await (await guess(code, "  Pizza \n place ")).json<Invitation>();
	expect(first.guesses).toEqual([{ text: "Pizza place", clue: 1 }]);
	expect(first.mayGuess).toBe(false);
	expect(await answerOf(await guess(code, "Curry"))).toEqual([409, { error: "guessed" }]);

	at("2027-02-12T09:00:00Z");
	// The newest first, and then the one that was missed.
	await guess(code, "Ramen");
	expect((await see(code)).mayGuess).toBe(true);
	const all = await (await guess(code, "Burgers")).json<Invitation>();
	const guesses = [
		{ text: "Pizza place", clue: 1 },
		{ text: "Burgers", clue: 2 },
		{ text: "Ramen", clue: 3 },
	];
	expect(all.guesses).toEqual(guesses);
	expect(await answerOf(await guess(code, "Sushi"))).toEqual([409, { error: "guessed" }]);
	expect((await mine(sam))[0]?.guesses).toEqual(guesses);

	// They stay when the plan changes.
	expect(await sam.status("PUT", `/surprises/${id}`, { ...dinner, at: "20:00" })).toBe(204);
	expect((await see(code)).guesses).toEqual(guesses);
});

it("keeps only the first of two guesses at the same moment, and none once the lid is off", async () => {
	const { code } = await plan(await someone("Sam"));
	const both = await Promise.all([guess(code, "Pizza"), guess(code, "Curry")]);
	expect(both.map(({ status }) => status).toSorted((one, other) => one - other)).toEqual([
		200, 409,
	]);
	expect((await see(code)).guesses).toHaveLength(1);
	at("2027-02-13T19:30:00Z");
	expect((await see(code)).mayGuess).toBe(false);
	expect(await answerOf(await guess(code, "Noodles"))).toEqual([409, { error: "guessed" }]);
});

it.each([undefined, 7, "", "   ", "x".repeat(41), { text: "x" }])(
	"turns down a guess that isn't one: %j",
	async (text) => {
		const { code } = await plan(await someone("Sam"));
		expect(await answerOf(await guess(code, text))).toEqual([400, { error: "invalid_guess" }]);
	},
);

const isGone = async (code: unknown) => {
	expect(await answerOf(await look(code))).toEqual([404, { error: "gone" }]);
	expect(
		await answerOf(await request("POST", "/surprises/guess", undefined, { code, text: "x" })),
	).toEqual([404, { error: "gone" }]);
};

it("gives the same answer for a link that is unknown, over, deleted or stopped", async () => {
	for (const code of [newKey(), "", "x", undefined, 7, null, ["x"], { a: 1 }]) {
		await isGone(code);
	}
	const sam = await someone("Sam");
	const deleted = await plan(sam);
	expect(await sam.status("DELETE", `/surprises/${deleted.id}`)).toBe(204);
	await isGone(deleted.code);

	const { code } = await plan(sam);
	const stop = env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(sam.id);
	await stop.run();
	await isGone(code);
	await env.DB.prepare("DELETE FROM suspensions").run();
	at("2027-02-20T19:29:59Z");
	expect((await see(code)).place).toEqual(place);
	at("2027-02-20T19:30:00Z");
	await isGone(code);
	expect(await mine(sam)).toEqual([]);
});

it("lets someone suspended plan and change nothing", async () => {
	const sam = await someone("Sam");
	const { id } = await plan(sam);
	await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(sam.id).run();
	expect(await answerOf(await sam.call("POST", "/surprises", dinner))).toEqual([
		403,
		{ error: "suspended" },
	]);
	expect(await sam.status("PUT", `/surprises/${id}`, dinner)).toBe(403);
});

it("gives a planner their own, the soonest first, and lets nobody else change them", async () => {
	const [sam, alex] = [await someone("Sam"), await someone("Alex")];
	const later = await plan(sam, { on: "2027-02-14" });
	const sooner = await plan(sam);
	expect(await mine(sam)).toEqual([
		{ ...dinner, id: sooner.id, guesses: [], ends: "2027-02-20T19:30:00.000Z" },
		{
			...dinner,
			on: "2027-02-14",
			id: later.id,
			guesses: [],
			ends: "2027-02-21T19:30:00.000Z",
		},
	]);
	expect(await mine(alex)).toEqual([]);
	for (const method of ["PUT", "DELETE"]) {
		for (const id of [sooner.id, crypto.randomUUID()]) {
			expect(await answerOf(await alex.call(method, `/surprises/${id}`, dinner))).toEqual([
				404,
				{ error: "no_surprise" },
			]);
		}
	}
	expect(await mine(sam)).toHaveLength(2);
});

it("changes a plan until dinner, and not after", async () => {
	const sam = await someone("Sam");
	const { id, code } = await plan(sam);
	const change = (more: object) => sam.call("PUT", `/surprises/${id}`, { ...dinner, ...more });
	expect((await change({ on: "2027-02-11", meet: "home" })).status).toBe(204);
	expect(await see(code)).toMatchObject({ on: "2027-02-11", meet: "home" });
	at("2027-02-11T19:30:00Z");
	expect(await answerOf(await change({}))).toEqual([409, { error: "too_late" }]);
	expect((await see(code)).place).toEqual(place);
});

it("keeps the code only scrambled, and gives it once", async () => {
	const sam = await someone("Sam");
	const { code } = await plan(sam);
	expect(code).toMatch(/^[\w-]{43}$/);
	const row = await env.DB.prepare("SELECT * FROM surprises WHERE planner_id = ?")
		.bind(sam.id)
		.first();
	expect(JSON.stringify(row)).not.toContain(code);
	expect(JSON.stringify(await mine(sam))).not.toContain(code);
});

it("allows 20 dinners to come, even when many are asked for at once", async () => {
	const sam = await someone("Sam");
	const answers = await Promise.all(
		Array.from({ length: 25 }, () => sam.call("POST", "/surprises", dinner)),
	);
	const refused = answers.filter(({ status }) => status === 409);
	expect(refused).toHaveLength(5);
	expect(await refused[0]?.json()).toEqual({ error: "too_many" });
	at("2027-02-13T19:30:00Z");
	await plan(sam, { on: "2027-02-14" });
});

it.each([
	["nothing", undefined],
	["a word", "dinner"],
	["no guest", { ...dinner, guest: " " }],
	["a long guest", { ...dinner, guest: "x".repeat(31) }],
	["no meeting point", { ...dinner, meet: "" }],
	["a long meeting point", { ...dinner, meet: "x".repeat(61) }],
	["no first clue", { ...dinner, clues: ["", "b", "c"] }],
	["two clues", { ...dinner, clues: ["a", "b"] }],
	["four clues", { ...dinner, clues: ["a", "b", "c", "d"] }],
	["a long clue", { ...dinner, clues: ["a", "x".repeat(81), ""] }],
	["a clue that is a number", { ...dinner, clues: ["a", 2, ""] }],
	["a long extra clue", { ...dinner, extra: "x".repeat(81) }],
	["no extra clue at all", { ...dinner, extra: undefined }],
	["no place", { ...dinner, place: undefined }],
	["a place without a name", { ...dinner, place: { address: "x" } }],
	["a place with an endless name", { ...dinner, place: { name: "x".repeat(201) } }],
	["a pair for a position", { ...dinner, place: { name: "x", position: [-2, 53] } }],
	[
		"a position off the map",
		{ ...dinner, place: { name: "x", position: { longitude: 0, latitude: 91 } } },
	],
	["a day that isn't one", { ...dinner, on: "2027-02-30" }],
	["a time that isn't one", { ...dinner, at: "25:00" }],
])("turns down a plan with %s", async (_, body) => {
	const sam = await someone("Sam");
	expect(await answerOf(await sam.call("POST", "/surprises", body))).toEqual([
		400,
		{ error: "invalid_surprise" },
	]);
});

it("turns down a dinner that was or is too far ahead, and one that is too large", async () => {
	const sam = await someone("Sam");
	for (const more of [
		{ on: "2027-02-09" },
		{ on: "2027-02-10", at: "12:00" },
		{ on: "2027-04-12" },
	]) {
		expect(await answerOf(await sam.call("POST", "/surprises", { ...dinner, ...more }))).toEqual([
			400,
			{ error: "invalid_time" },
		]);
	}
	expect(await sam.status("POST", "/surprises", { ...dinner, more: "x".repeat(9000) })).toBe(413);
	expect(await mine(sam)).toEqual([]);
});

it("keeps only what it knows of a plan", async () => {
	const sam = await someone("Sam");
	await plan(sam, { note: "hello", place: { ...place, score: 9 } });
	const [kept] = await mine(sam);
	expect(kept).not.toHaveProperty("note");
	expect(kept?.place).toEqual(place);
});

it("keeps the exact kind of the place, and gives it to the guest only at dinner time", async () => {
	const sam = await someone("Sam");
	const drinks = { ...place, kind: "Coffee", exactKind: "Drinks" };
	const { code } = await plan(sam, { place: drinks });
	expect((await mine(sam))[0]?.place).toEqual(drinks);
	expect(JSON.stringify(await see(code))).not.toMatch(/Coffee|Drinks/);
	at("2027-02-13T19:30:00Z");
	expect((await see(code)).place).toEqual(drinks);

	at("2027-02-10T12:00:00Z");
	for (const exactKind of [7, "Sweets and desserts", "x".repeat(500)]) {
		const other = await plan(sam, { place: { ...drinks, exactKind } });
		const kept = (await mine(sam)).find(({ id }) => id === other.id);
		expect(kept?.place).toEqual({ ...place, kind: "Coffee" });
	}
});

const count = () => env.DB.prepare("SELECT count(*) AS n FROM surprises").first<number>("n");
const daily = () =>
	app.scheduled(
		createScheduledController({ cron: "0 7,13,19 * * *" }),
		testEnv,
		createExecutionContext(),
	);

it("deletes a dinner at the first check after its link ends, also while it is switched off", async () => {
	await env.DB.prepare("DELETE FROM surprises").run();
	await plan(await someone("Sam"));
	at("2027-02-20T19:29:00Z");
	await daily();
	expect(await count()).toBe(1);
	await env.DB.prepare("INSERT INTO switched_off (feature) VALUES ('surprises')").run();
	at("2027-02-20T19:30:00Z");
	await daily();
	expect(await count()).toBe(0);
	await env.DB.prepare("DELETE FROM switched_off").run();
	// The privacy page says within a day. If one of these fails, the next is at most 18 hours later.
	expect(settings).toContain('schedule: "0 7,13,19 * * *"');
});

it("deletes the dinners of an account that is deleted", async () => {
	await env.DB.prepare("DELETE FROM surprises").run();
	const sam = await someone("Sam");
	const { code } = await plan(sam);
	expect(await sam.status("POST", "/me/delete", {})).toBe(204);
	expect(await count()).toBe(0);
	await isGone(code);
});

it("lets one address ask only so often", async () => {
	const from = { "CF-Connecting-IP": "one-guest" };
	for (const path of ["/surprises/look", "/surprises/guess"]) {
		const answers = await Promise.all(
			Array.from({ length: 80 }, () =>
				request("POST", path, undefined, { code: newKey(), text: "x" }, from),
			),
		);
		expect(answers.some(({ status }) => status === 429)).toBe(true);
	}
});

it("reads few rows to show an invitation", async () => {
	const sam = await someone("Sam");
	const { code } = await plan(sam);
	const prepare = vi.spyOn(testEnv.DB, "prepare");
	await see(code);
	const switchAlone = ["SELECT 1 FROM switched_off WHERE feature = ?"];
	expect(prepare).toHaveBeenCalledTimes(2);
	expect(prepare.mock.calls[0]).toEqual(switchAlone);
	prepare.mockClear();
	await look("not a code");
	expect(prepare.mock.calls).toEqual([switchAlone]);
});

it("answers as if none of it existed while it is off, and stores nothing", async () => {
	const sam = await someone("Sam");
	const { id, code } = await plan(sam);
	const before = await count();
	const ways: Array<() => void | Promise<void>> = [
		...["off", "", "yes", undefined].map((off) => () => {
			Object.assign(testEnv, { SURPRISES: off });
		}),
		async () => {
			Object.assign(testEnv, { SURPRISES: "on" });
			await env.DB.prepare("INSERT INTO switched_off (feature) VALUES ('surprises')").run();
		},
	];
	for (const switchOff of ways) {
		await switchOff();
		for (const [method, path, body] of [
			["POST", "/surprises", dinner],
			["GET", "/surprises"],
			["PUT", `/surprises/${id}`, dinner],
			["DELETE", `/surprises/${id}`],
			["POST", "/surprises/look", { code }],
			["POST", "/surprises/guess", { code, text: "Pizza" }],
		] as const) {
			for (const key of [sam.key, undefined]) {
				const response = await request(method, path, key, body);
				const missing = await request(method, "/nope", key, body);
				expect([path, response.status, [...response.headers], await response.text()]).toEqual([
					path,
					404,
					[...missing.headers],
					await missing.text(),
				]);
			}
		}
	}
	expect(await count()).toBe(before);
	await env.DB.prepare("DELETE FROM switched_off").run();
	expect((await see(code)).guesses).toEqual([]);
	// So that the app knows whether to offer it to someone without an account.
	expect((await request("GET", "/surprises")).status).toBe(401);
});

it("says that something broke, and never that it is off, when the database doesn't answer", async () => {
	const sam = await someone("Sam");
	const { id, code } = await plan(sam);
	vi.spyOn(testEnv.DB, "prepare").mockImplementation(() => {
		throw new Error("busy");
	});
	for (const response of [
		await sam.call("POST", "/surprises", dinner),
		await sam.call("GET", "/surprises"),
		await sam.call("PUT", `/surprises/${id}`, dinner),
		await look(code),
		await guess(code, "Pizza"),
	]) {
		expect(await answerOf(response)).toEqual([500, { error: "server_error" }]);
	}
});

it("is on, on the live server too", () => {
	expect(settings).toContain('SURPRISES: bindings.text("on")');
	expect(env.SURPRISES).toBe("on");
});
