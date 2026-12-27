import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import settings from "../cloudflare.config.ts?raw";
import app from "../src/index.ts";
import { mail, person, request, testEnv, think } from "./people.ts";
import type { Person } from "./people.ts";

const body = {
	heard: ["Bundobust yesterday, eight. Loved the okra fries."],
	places: ["Bundobust", "Bao"],
	today: "2026-12-26",
};
const visit = {
	heard: "Bundobust yesterday, eight. Loved the okra fries.",
	place: "Bundobust",
	day: "2026-12-25",
	score: 8,
	price: null,
	people: [],
	dishes: [{ name: "okra fries", rating: "loved" }],
	note: null,
	unsure: [],
};
/** 20 neurons are 220 millionths of a dollar. */
const answer = (content: object, neurons = 20) => ({
	choices: [{ message: { content: JSON.stringify(content) } }],
	usage: { neurons },
});
const say = (who: Person, more: object = {}) => who.call("POST", "/voice", { ...body, ...more });
const day = new Date().toISOString().slice(0, 10);
const month = day.slice(0, 7);
const used = async (period: string, who: string | null = null) =>
	(await env.DB.prepare("SELECT used FROM voice_counts WHERE period = ? AND person_id IS ?")
		.bind(period, who)
		.first<number>("used")) ?? 0;
const failed = (message: string) => think.mockRejectedValueOnce(new Error(message));

beforeEach(async () => {
	await env.DB.batch([
		env.DB.prepare("DELETE FROM voice_counts"),
		env.DB.prepare("DELETE FROM voice_alarms"),
	]);
	mail.mockReset();
	think.mockReset();
	think.mockImplementation(async () => answer(visit));
	Object.assign(testEnv, {
		VOICE_A_DAY_EACH: "20",
		VOICE_A_DAY_IN_ALL: "1000",
		VOICE_DOLLARS_A_MONTH: "10",
		// The real one has a test of its own.
		VOICE_LIMIT: { limit: async () => ({ success: true }) },
	});
});
afterEach(() => {
	vi.restoreAllMocks();
});

it("fills in a visit, and sends the AI only the words, the places and the day", async () => {
	const alex = await person("Alexandrina");
	const response = await say(alex, { heard: ["Bundle bust, eight", " Bundobust  eight "] });
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	const { heard: _, ...rest } = visit;
	expect(await response.json()).toEqual(rest);
	expect(think).toHaveBeenCalledTimes(1);
	const [, asked] = think.mock.lastCall ?? [];
	expect(asked).toMatchObject({
		messages: [
			{ role: "system" },
			{
				role: "user",
				content: [
					"Today is Saturday 2026-12-26. Days before today: Friday 2026-12-25, Thursday 2026-12-24, Wednesday 2026-12-23, Tuesday 2026-12-22, Monday 2026-12-21, Sunday 2026-12-20, Saturday 2026-12-19.",
					"Places nearby: Bundobust, Bao.",
					"Words heard, version by version:",
					'A: "Bundle bust, eight"',
					'B: "Bundobust eight"',
				].join("\n"),
			},
		],
		max_tokens: 1400,
	});
	expect(JSON.stringify(think.mock.calls)).not.toMatch(new RegExp(`Alexandrina|${alex.id}`));
});

it("starts every question with the same words, so that they are only paid for once", async () => {
	const alex = await person("Alex");
	await say(alex);
	await say(alex, { heard: ["Something else"], places: ["The Corner"], today: "2026-01-01" });
	const [first, second] = think.mock.calls.map(
		([, asked]) => JSON.stringify(asked).split('"role":"user"')[0],
	);
	expect(first).toBe(second);
	expect(JSON.stringify(think.mock.lastCall)).toContain("The place is already chosen: The Corner.");
});

it.each([
	undefined,
	"words",
	[],
	{},
	{ ...body, heard: [] },
	{ ...body, heard: ["  "] },
	{ ...body, heard: ["a", "b", "c"] },
	{ ...body, heard: ["a".repeat(1501)] },
	{ ...body, heard: "Bundobust" },
	{ ...body, heard: [1] },
	{ ...body, places: [] },
	{ ...body, places: Array(41).fill("Bao") },
	{ ...body, places: ["a".repeat(101)] },
	{ ...body, places: [" "] },
	{ ...body, places: [{ name: "Bao" }] },
	{ ...body, today: "2026-02-30" },
	{ ...body, today: "yesterday" },
	{ ...body, today: undefined },
	// Nothing else may be sent, so a mistake in the app shows at once.
	{ ...body, people: ["Ana"] },
	{ ...body, latitude: 53.8 },
])("turns down %j, and counts nothing", async (bad) => {
	const alex = await person("Alex");
	const response = await alex.call("POST", "/voice", bad);
	expect([response.status, await response.json()]).toEqual([400, { error: "invalid_voice" }]);
	expect(think).not.toHaveBeenCalled();
	expect(await used(day)).toBe(0);
});

it("takes the most that may be sent, in any letters", async () => {
	const alex = await person("Alex");
	const most = { heard: Array(2).fill("ก".repeat(1500)), places: Array(40).fill("饭".repeat(100)) };
	expect((await say(alex, most)).status).toBe(200);
});

it("stops reading a body that is too large", async () => {
	const alex = await person("Alex");
	let pieces = 0;
	const endless = new ReadableStream({
		pull(controller) {
			pieces += 1;
			controller.enqueue(new Uint8Array(8 * 1024).fill(32));
			if (pieces === 1000) {
				controller.close();
			}
		},
	});
	const response = await app.request(
		"/voice",
		{ method: "POST", headers: { Authorization: `Bearer ${alex.key}` }, body: endless },
		testEnv,
		createExecutionContext(),
	);
	expect(response.status).toBe(400);
	expect(pieces).toBeLessThan(20);
	const honest = await request("POST", "/voice", alex.key, "x", { "Content-Length": "9999999" });
	expect(honest.status).toBe(400);
});

it.each([
	["a place that wasn't sent", { place: "Nando's" }, { place: null }],
	["a place in other letters", { place: " bundobust" }, { place: "Bundobust" }],
	["a score of 11", { score: 11 }, { score: null }],
	["a score of 0", { score: 0 }, { score: null }],
	["a score with many decimals", { score: 7.4999 }, { score: 7.5 }],
	["a price below nothing", { price: -4 }, { price: null }],
	["a price nobody pays", { price: 1e7 }, { price: null }],
	["a price with many decimals", { price: 12.3456 }, { price: 12.35 }],
	["a day to come", { day: "2026-12-27" }, { day: null }],
	["a day long ago", { day: "2024-12-25" }, { day: null }],
	["a day that isn't one", { day: "2026-11-31" }, { day: null }],
	["words for a day", { day: "yesterday" }, { day: null }],
	["blank names", { people: [" ", "Ana "] }, { people: ["Ana"] }],
	["a name that is a speech", { people: ["a".repeat(101)] }, { people: [] }],
	["a dish without a name", { dishes: [{ name: " ", rating: "ok" }] }, { dishes: [] }],
	[
		"no opinion",
		{ dishes: [{ name: "naan", rating: "unrated" }] },
		{ dishes: [{ name: "naan", rating: null }] },
	],
	["a blank note", { note: "  " }, { note: null }],
	[
		"what it may not be unsure of",
		{ unsure: ["score", "okra fries", "you"] },
		{ unsure: ["score", "okra fries"] },
	],
	["more than was asked for", { password: "x" }, {}],
])("never trusts the answer: %s", async (_, wrong, right) => {
	think.mockResolvedValueOnce(answer({ ...visit, ...wrong }));
	const { heard: _heard, ...rest } = visit;
	expect(await (await say(await person("Alex"))).json()).toEqual({ ...rest, ...right });
});

const many = (length: number) => Array.from({ length }, (_, index) => `n${index}`);
it("never fills in more than a visit holds", async () => {
	think.mockResolvedValueOnce(
		answer({
			...visit,
			people: many(500),
			dishes: many(500).map((name) => ({ name, rating: "ok" })),
			note: "a".repeat(9000),
		}),
	);
	const got = await (
		await say(await person("Alex"))
	).json<{ people: Array<string>; dishes: Array<object>; note: string }>();
	expect([got.people.length, got.dishes.length, got.note.length]).toEqual([20, 40, 1500]);
});

it.each([
	["a score in words", { score: "eight" }],
	["no dishes", { dishes: null }],
	["a dish as a word", { dishes: ["naan"] }],
	["a rating of its own", { dishes: [{ name: "naan", rating: "superb" }] }],
	["people as one word", { people: "Ana" }],
	["a place as a number", { place: 4 }],
	["a missing note", { note: undefined }],
])("counts an answer in another shape as failed: %s", async (_, wrong) => {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
	think.mockResolvedValueOnce(answer({ ...visit, ...wrong }));
	const alex = await person("Alex");
	const response = await say(alex);
	expect([response.status, await response.json()]).toEqual([503, { error: "failed" }]);
	expect(warn.mock.calls).toEqual([["A visit wasn’t filled in by voice: wrong_shape"]]);
	// It cost something, so it counts.
	expect(await used(day, alex.id)).toBe(1);
	expect(await used(month)).toBe(220);
});

it("is off for everyone when any of the limits is 0 or isn't a number", async () => {
	const alex = await person("Alex");
	const isOn = async () => (await (await alex.call("GET", "/voice")).json<{ on: boolean }>()).on;
	expect(await isOn()).toBe(true);
	for (const name of ["VOICE_A_DAY_EACH", "VOICE_A_DAY_IN_ALL", "VOICE_DOLLARS_A_MONTH"]) {
		for (const off of ["0", "", "-1", "many"]) {
			const before = { ...testEnv };
			Object.assign(testEnv, { [name]: off });
			expect([name, off, await isOn()]).toEqual([name, off, false]);
			const response = await say(alex);
			expect([response.status, await response.json()]).toEqual([503, { error: "off" }]);
			Object.assign(testEnv, before);
		}
	}
	const { AI } = testEnv;
	Object.assign(testEnv, { AI: undefined });
	expect(await isOn()).toBe(false);
	Object.assign(testEnv, { AI });
	expect(think).not.toHaveBeenCalled();
});

it("says whether it is on to anyone, from the settings and our switch alone, and not too often", async () => {
	const prepare = vi.spyOn(testEnv.DB, "prepare");
	const from = { "CF-Connecting-IP": "one-phone" };
	const response = await request("GET", "/voice", undefined, undefined, from);
	expect([response.status, await response.json()]).toEqual([200, { on: true }]);
	expect(prepare).toHaveBeenCalledOnce();
	expect(prepare).toHaveBeenCalledWith("SELECT 1 FROM switched_off WHERE feature = ?");
	const more = await Promise.all(
		Array.from({ length: 150 }, () => request("GET", "/voice", undefined, undefined, from)),
	);
	expect(more.some(({ status }) => status === 429)).toBe(true);
	expect((await request("POST", "/voice", undefined, body)).status).toBe(401);
});

it("has the limits that the owner agreed on the live server, and keeps requests out of the logs", () => {
	expect(settings).toContain('VOICE_A_DAY_EACH: bindings.text("20")');
	expect(settings).toContain('VOICE_A_DAY_IN_ALL: bindings.text(isTest ? "100" : "1000")');
	expect(settings).toContain('VOICE_DOLLARS_A_MONTH: bindings.text(isTest ? "0.50" : "10")');
	expect(settings).toContain("logs: { enabled: true, invocationLogs: false }");
	expect(settings).toContain("traces: { enabled: false }");
	expect(settings).toContain("issues: { enabled: false }");
});

it("lets one person ask three times a minute", async () => {
	Object.assign(testEnv, { VOICE_LIMIT: env.VOICE_LIMIT });
	const alex = await person("Alex");
	const answers = [];
	for (let count = 0; count < 5; count += 1) {
		answers.push((await say(alex)).status);
	}
	expect(answers.filter((status) => status === 200).length).toBeLessThanOrEqual(4);
	expect(answers.at(-1)).toBe(429);
	expect(await (await say(alex)).json()).toEqual({ error: "too-fast" });
	expect((await say(await person("Sam"))).status).toBe(200);
});

const tally = async (responses: Array<Response>) => {
	const counts: Record<string, number> = {};
	for (const response of responses) {
		const { error = "ok" } = await response.json<{ error?: string }>();
		const key = `${response.status} ${error}`;
		counts[key] = (counts[key] ?? 0) + 1;
	}
	return counts;
};
/** All of them have asked before the first is answered. */
function answerTogether() {
	const { promise: gate, resolve: open } = Promise.withResolvers<void>();
	think.mockImplementation(async () => {
		await gate;
		return answer(visit);
	});
	return () => setTimeout(open, 300);
}

it("holds each person's limit when they ask many times at once", async () => {
	Object.assign(testEnv, { VOICE_A_DAY_EACH: "5" });
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const open = answerTogether();
	const asked = [...Array(30).fill(alex), ...Array(3).fill(sam)].map((who: Person) => say(who));
	open();
	expect(await tally(await Promise.all(asked))).toEqual({ "200 ok": 8, "429 you": 25 });
	expect(think).toHaveBeenCalledTimes(8);
	expect([await used(day, alex.id), await used(day, sam.id), await used(day)]).toEqual([5, 3, 8]);
});

it("holds everyone's limit when many people ask at once", async () => {
	Object.assign(testEnv, { VOICE_A_DAY_IN_ALL: "7" });
	const people = await Promise.all(Array.from({ length: 25 }, () => person("Someone")));
	const open = answerTogether();
	const asked = people.map((who) => say(who));
	open();
	expect(await tally(await Promise.all(asked))).toEqual({ "200 ok": 7, "429 everyone": 18 });
	expect(think).toHaveBeenCalledTimes(7);
	expect(await used(day)).toBe(7);
});

it("holds the month's money when many ask at once, counting what is still on its way", async () => {
	// The most that one can cost is about half a cent, so a few fit at once and no more.
	Object.assign(testEnv, { VOICE_DOLLARS_A_MONTH: "0.02" });
	const people = await Promise.all(Array.from({ length: 25 }, () => person("Someone")));
	const open = answerTogether();
	const asked = people.map((who) => say(who));
	open();
	const { "200 ok": went = 0, ...others } = await tally(await Promise.all(asked));
	expect(went).toBeGreaterThan(1);
	expect(went).toBeLessThan(6);
	expect(others).toEqual({ "429 everyone": 25 - went });
	expect(think).toHaveBeenCalledTimes(went);
	// Afterwards only what they cost is counted, so there is room again.
	expect(await used(month)).toBe(220 * went);
	expect((await say(await person("Alex"))).status).toBe(200);
});

it("gives back what a refusal didn't cost, and keeps what a failure may have cost", async () => {
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	const alex = await person("Alex");
	failed("3040: Capacity temporarily exceeded, please try again.");
	const response = await say(alex);
	expect([response.status, await response.json()]).toEqual([503, { error: "failed" }]);
	expect([await used(day, alex.id), await used(day), await used(month)]).toEqual([0, 0, 0]);
	failed("Network connection lost");
	expect((await say(alex)).status).toBe(503);
	expect([await used(day, alex.id), await used(day)]).toEqual([1, 1]);
	expect(await used(month)).toBeGreaterThan(960);
});

it("emails us once when a shared limit is nearly reached, however many ask", async () => {
	Object.assign(testEnv, { VOICE_A_DAY_IN_ALL: "10" });
	const people = await Promise.all(Array.from({ length: 10 }, () => person("Alexandrina")));
	for (const who of people.slice(0, 7)) {
		await say(who);
	}
	expect(mail).not.toHaveBeenCalled();
	await Promise.all(people.slice(7).map((who) => say(who)));
	await say(await person("Late"));
	expect(mail).toHaveBeenCalledTimes(1);
	expect(mail.mock.lastCall?.[0]).toMatchObject({
		to: "us@example.com",
		subject: "Logging by voice is near today’s limit",
	});

	// The month has one of its own.
	Object.assign(testEnv, { VOICE_A_DAY_IN_ALL: "1000", VOICE_DOLLARS_A_MONTH: "1" });
	think.mockResolvedValueOnce(answer(visit, 75_000));
	await say(await person("Alex"));
	await say(await person("Alex"));
	expect(mail).toHaveBeenCalledTimes(2);
	expect(mail.mock.lastCall?.[0]).toMatchObject({
		subject: "Logging by voice is near this month’s limit",
	});
	expect(JSON.stringify(mail.mock.calls)).not.toMatch(/Alexandrina|Bundobust|okra/);
});

it("emails us once a day when the credit has run out, and again if that email failed", async () => {
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const alex = await person("Alex");
	const noCredit = "2021: Insufficient balance; add money to your gateway or use BYOK";
	mail.mockRejectedValueOnce(new Error("us@example.com is full"));
	failed(noCredit);
	expect((await say(alex)).status).toBe(503);
	expect(JSON.stringify(error.mock.calls)).not.toContain("example.com");
	failed(noCredit);
	await say(alex);
	failed(noCredit);
	await say(alex);
	expect(mail).toHaveBeenCalledTimes(2);
	expect(mail.mock.lastCall?.[0]).toMatchObject({ subject: "Logging by voice has no credit left" });
	expect(await used(day, alex.id)).toBe(0);
});

it("never puts words, places or answers in a log, an error, an email or the database", async () => {
	const secret = "Zanzibarquux";
	const logs = (["log", "info", "debug", "warn", "error"] as const).map((level) =>
		vi.spyOn(console, level).mockImplementation(() => undefined),
	);
	const alex = await person("Alex");
	const told = { heard: [`${secret} heard`], places: [`${secret} place`] };
	const outcomes: Array<() => object> = [
		() => think.mockResolvedValueOnce(answer({ ...visit, note: secret })),
		() => think.mockResolvedValueOnce(answer({ ...visit, score: secret })),
		() => think.mockResolvedValueOnce({ choices: [{ message: { content: `{${secret}` } }] }),
		() => failed(`2021: ${secret}`),
		() => failed(`${secret} broke it`),
		() => think.mockRejectedValueOnce(secret),
	];
	for (const outcome of outcomes) {
		outcome();
		const text = await (await say(alex, told)).text();
		if (!text.startsWith('{"place"')) {
			expect(text).not.toContain(secret);
		}
	}
	// A body that can't be read, and a database that can't be written to.
	await request("POST", "/voice", alex.key, { ...body, ...told, [secret]: 1 });
	const batch = vi
		.spyOn(testEnv.DB, "batch")
		.mockRejectedValue(new Error(`D1_ERROR near ${secret}`));
	const response = await say(alex, told);
	expect([response.status, await response.json()]).toEqual([500, { error: "server_error" }]);
	batch.mockRestore();

	expect(mail).toHaveBeenCalled();
	const written = logs
		.flatMap((log): Array<unknown> => log.mock.calls.flat())
		.map((line) =>
			line instanceof Error ? `${line.message} ${line.stack}` : JSON.stringify(line),
		);
	expect(written.length).toBeGreaterThan(3);
	expect(written.join("\n")).not.toContain(secret);
	expect(JSON.stringify(mail.mock.calls)).not.toContain(secret);
	const { results: tables } = await env.DB.prepare(
		"SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE 'voice%'",
	).all<{ name: string }>();
	expect(tables.length).toBe(2);
	for (const { name } of tables) {
		const { results } = await env.DB.prepare(`SELECT * FROM ${name}`).all();
		expect(JSON.stringify(results)).not.toContain(secret);
	}
});

/** The days and months that are still kept. */
const left = async () =>
	(
		await env.DB.prepare(
			"SELECT period FROM voice_counts UNION ALL SELECT period FROM voice_alarms ORDER BY 1",
		).all<{ period: string }>()
	).results.map(({ period }) => period);
it("forgets the counts of earlier days, and keeps only what each month cost", async () => {
	const alex = await person("Alex");
	const old = async () => {
		const add = env.DB.prepare(
			"INSERT INTO voice_counts (person_id, period, used) VALUES (?, ?, 1)",
		);
		await env.DB.batch([
			add.bind(alex.id, "2026-01-31"),
			add.bind(null, "2026-01-31"),
			env.DB.prepare("INSERT INTO voice_alarms (what, period) VALUES ('day', '2026-01-31')"),
		]);
	};
	await env.DB.prepare("INSERT INTO voice_counts (period, used) VALUES ('2026-01', 5)").run();
	// By the next one who asks, and by the check three times a day when nobody does.
	await old();
	await say(alex);
	expect(await left()).toEqual(["2026-01", month, day, day]);
	await old();
	await app.scheduled(
		createScheduledController({ cron: "0 7,13,19 * * *" }),
		testEnv,
		createExecutionContext(),
	);
	expect(await left()).toEqual(["2026-01", month, day, day]);
});

it("forgets someone's counts with their account", async () => {
	const alex = await person("Alex");
	await say(alex);
	expect(await used(day, alex.id)).toBe(1);
	expect(await alex.status("POST", "/me/delete", {})).toBe(204);
	expect(await used(day, alex.id)).toBe(0);
	expect(await used(day)).toBe(1);
});
