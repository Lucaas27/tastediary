import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { askAI, mostItCosts, reader } from "../src/ai.ts";
import type { Question } from "../src/ai.ts";

afterEach(() => {
	vi.useRealTimers();
});

const question: Question = {
	instructions: "The same for everyone",
	words: "a secret",
	shape: { name: "made_up", schema: { type: "object" } },
	mostTokens: 800,
};
const run = vi.fn<(...asked: Array<unknown>) => Promise<object>>();
const ask = () => askAI({ AI: Object.assign(env.AI, { run }) }, reader, question);
const says = (content: unknown, usage: unknown = { neurons: 20 }) =>
	run.mockResolvedValueOnce({ choices: [{ message: { content } }], usage });

it("sends what everyone shares first, asks for no log and no copy, and doesn't let it think", async () => {
	says('{"a":1}');
	expect(await ask()).toEqual({ answer: { a: 1 }, spent: 220 });
	expect(run).toHaveBeenCalledTimes(1);
	const [name, asked, options] = run.mock.lastCall ?? [];
	expect(name).toBe("@cf/deepseek-ai/deepseek-v4.1-flash-1214");
	expect(asked).toEqual({
		messages: [
			{ role: "system", content: "The same for everyone" },
			{ role: "user", content: "a secret" },
		],
		max_tokens: 800,
		temperature: 0,
		response_format: {
			type: "json_schema",
			json_schema: { name: "made_up", schema: { type: "object" }, strict: true },
		},
		chat_template_kwargs: { enable_thinking: false },
	});
	expect(options).toMatchObject({
		gateway: { id: "tastediary", collectLog: false, skipCache: true },
	});
});

it.each([undefined, null, "", "{", "[1", 7])(
	"takes %j for no answer, and still counts it",
	async (content) => {
		says(content);
		expect(await ask()).toEqual({ problem: "unreadable", spent: 220 });
	},
);

it("counts more rather than less when the answer doesn't say what it used", async () => {
	for (const usage of [null, {}, { neurons: 0 }, { neurons: -5 }, { neurons: "20" }]) {
		says('{"a":1}', usage);
		const { spent } = await ask();
		expect(spent).toBeGreaterThan(960);
		expect(spent).toBeLessThanOrEqual(mostItCosts(reader, question));
	}
});

it("knows a refusal that costs nothing from a failure that may have cost something", async () => {
	for (const [message, problem] of [
		["2021: Insufficient balance; add money to your gateway or use BYOK", "no_credit"],
		["AiError: 2052: Insufficient unified billing balance for this request.", "no_credit"],
		["2018: Unified billing rate limit exceeded for this gateway.", "refused"],
		["3040: Capacity temporarily exceeded, please try again.", "refused"],
	]) {
		run.mockRejectedValueOnce(new Error(message));
		expect(await ask()).toEqual({ problem, spent: 0 });
	}
	run.mockRejectedValueOnce(new Error("a secret 2021 was said"));
	const { spent, ...rest } = await ask();
	expect(rest).toEqual({ problem: "failed" });
	expect(spent).toBeGreaterThan(960);
});

it("gives up after eight seconds, without trying again", async () => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	run.mockClear();
	run.mockReturnValueOnce(new Promise<never>(() => {}));
	const done = vi.fn<(outcome: unknown) => void>();
	const asked = ask().then(done);
	await vi.advanceTimersByTimeAsync(7999);
	expect(done).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(1);
	await asked;
	expect(done.mock.lastCall?.[0]).toMatchObject({ problem: "too_slow" });
	expect(run).toHaveBeenCalledTimes(1);
});

it("waits longer for a question that asks for it", async () => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	run.mockReturnValueOnce(new Promise<never>(() => {}));
	const done = vi.fn<(outcome: unknown) => void>();
	const asked = askAI({ AI: Object.assign(env.AI, { run }) }, reader, {
		...question,
		patience: 15_000,
	}).then(done);
	await vi.advanceTimersByTimeAsync(14_999);
	expect(done).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(1);
	await asked;
	expect(done.mock.lastCall?.[0]).toMatchObject({ problem: "too_slow" });
});
