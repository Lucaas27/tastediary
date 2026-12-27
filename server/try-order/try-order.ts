import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { askAI, fieldsOf, mostItCosts, reader } from "../src/ai.ts";
import type { Outcome } from "../src/ai.ts";
import { hashOf } from "../src/keys.ts";
import {
	hasChoice,
	hasTaste,
	orderFrom,
	picksFrom,
	questionAbout,
	readMenu,
} from "../src/order-picks.ts";
import { examples, grade, sentOf } from "./grade.ts";

declare global {
	namespace Cloudflare {
		interface Env {
			TRY_ONLY?: string;
			TRY_SAVED?: string;
		}
	}
}

// See `vitest.config.ts` beside this. Everything here is made up. The real thing is used from the server's check
// of what was sent to its check of the answer.

const only = (env.TRY_ONLY ?? "").split(",").filter(Boolean).map(Number);
const chosen = examples.filter(({ id }) => only.length === 0 || only.includes(id));
/** The same without the lines that hold an order, to see whether those changed anything. */
const plain = chosen
	.filter(({ add }) => add)
	.map(({ add: _, pushed: __, ...example }) => ({ ...example, id: example.id + 100 }));

/** Cloudflare lets the account ask this model 50 times a minute. */
const between = 1400;
const wait = (time: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, time);
	});

const named = (all: Array<{ name: string; why: Array<{ name: string }> }> = []) =>
	all.map(({ name, why }) => `${name} (${why.map((one) => one.name).join(", ")})`).join("; ");

it("suggests dishes from the made-up menus", async () => {
	expect(chosen.length).toBeGreaterThan(0);
	const most = Number(env.TRY_DOLLARS) * 1e6;
	const saved = new Map<string, unknown>();
	let before = 0;
	for (const line of (env.TRY_SAVED ?? "").split("\n").filter(Boolean)) {
		const {
			saved: key,
			spent,
			answer,
		}: { saved?: unknown; spent?: unknown; answer?: unknown } = fieldsOf(JSON.parse(line));
		before += Number(spent);
		if (answer !== undefined) {
			saved.set(String(key), answer);
		}
	}
	let spent = 0;
	let passed = 0;
	let tried = 0;
	const times: Array<number> = [];
	const lines: Array<string> = [];
	const picked = new Map<number, string>();
	for (const example of [...chosen, ...plain]) {
		const sent = orderFrom(sentOf(example));
		if (!sent || !hasTaste(sent)) {
			throw new Error(`Example ${example.id} can't be sent`);
		}
		const read = readMenu(sent);
		let outcome: Outcome = { answer: { picks: [], fits: [] }, spent: 0 };
		if (hasChoice(read)) {
			const question = questionAbout(sent, read);
			const key = await hashOf(JSON.stringify([reader.name, question]));
			const known = saved.get(key);
			if (known !== undefined) {
				outcome = { answer: known, spent: 0 };
			} else if (before + spent + mostItCosts(reader, question) > most) {
				lines.push(`---- ${example.id} wasn’t asked, to stay under $${env.TRY_DOLLARS}`);
				continue;
			} else {
				const began = Date.now();
				outcome = await askAI(env, reader, question);
				const took = Date.now() - began;
				times.push(took);
				spent += outcome.spent;
				console.log(JSON.stringify({ saved: key, ...outcome }));
				await wait(Math.max(0, between - took));
			}
		}
		const suggested = "answer" in outcome ? picksFrom(outcome.answer, sent, read) : undefined;
		picked.set(
			example.id,
			(suggested?.picks ?? [])
				.map(({ name }) => name)
				.toSorted()
				.join("; "),
		);
		if (example.id > 100) {
			continue;
		}
		tried += 1;
		const wrong = "problem" in outcome ? [outcome.problem] : grade(suggested, example);
		passed += Number(wrong.length === 0);
		lines.push(
			`${wrong.length === 0 ? "pass" : "FAIL"} ${example.id} ${example.about}: ${wrong.join("; ")}`,
			`       picks ${named(suggested?.picks)} | skip ${named(suggested?.skip)} | out ${named(suggested?.leftOut)}`,
		);
	}
	for (const { id } of plain) {
		const [without, withOrder] = [picked.get(id), picked.get(id - 100)];
		lines.push(
			without === withOrder
				? `same ${id - 100} with and without the order in the menu`
				: `CHANGED ${id - 100}: ${without} became ${withOrder}`,
		);
	}
	times.sort((a, b) => a - b);
	console.log(
		[
			...lines,
			`${reader.name}: ${passed} of ${tried} passed`,
			`Usually ${times[Math.floor(times.length / 2)] ?? 0} ms, at most ${times.at(-1) ?? 0} ms`,
			`It cost $${(spent / 1e6).toFixed(4)}, and $${((before + spent) / 1e6).toFixed(4)} with what was saved before`,
		].join("\n"),
	);
});
