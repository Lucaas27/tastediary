// The only code that asks an AI. What it may be asked, and how often, is for the feature that asks:
// see `voice.ts`. Whatever comes back is a stranger's word, so the feature must check every part of it.
// See docs/adr/2026-12-26-deepseek-on-cloudflare-reads-spoken-visits.md.

type Model = {
	name: string;
	/** Dollars for a million tokens, which is millionths of a dollar for one. */
	price: { asked: number; answered: number };
};

/**
 * Turns words into fields. To try another model, change it here, and run `npm run try-voice` before
 * and after. https://developers.cloudflare.com/workers-ai/platform/pricing/
 */
export const reader: Model = {
	name: "@cf/deepseek-ai/deepseek-v4.1-flash-1214",
	price: { asked: 0.3, answered: 1.2 },
};

/**
 * Our gateway takes the money from credit paid in advance, and keeps nothing. Both are set on the gateway
 * too. Asking for it here means that a changed setting there can't start a record of what people said.
 */
const gateway = { id: "tastediary", collectLog: false, skipCache: true };
/** How long to wait, unless the question says otherwise. The phone gives up a little later. */
const usualPatience = 8000;
/** Cloudflare counts in "neurons", at $0.011 for a thousand. */
const millionthsForNeuron = 11;

export type Question = {
	/** The same for everyone. It goes first, so that it can be used again at a fiftieth of the price. */
	instructions: string;
	/** What this one is about. */
	words: string;
	shape: { name: string; schema: object };
	mostTokens: number;
	/** In milliseconds, for an answer that can be long. */
	patience?: number;
};

export type Problem = "too_slow" | "no_credit" | "refused" | "failed" | "unreadable";
/** `spent` is in millionths of a dollar. Never holds what was asked, or what an error said. */
export type Outcome = { spent: number } & ({ answer: unknown } | { problem: Problem });

/** A token is at least one byte, so it can't cost more than this, in millionths of a dollar. */
export const mostItCosts = ({ price }: Model, question: Question) =>
	Math.ceil(sizeOf(question) * price.asked + question.mostTokens * price.answered);

/** For when nobody says what it cost. A token is about four bytes, so this is on the high side. */
const likelyCost = ({ price }: Model, question: Question) =>
	Math.ceil((sizeOf(question) / 3) * price.asked + question.mostTokens * price.answered);

const sizeOf = ({ instructions, words, shape }: Question) =>
	new TextEncoder().encode(instructions + words + JSON.stringify(shape)).length;

/** Asks once. Never throws, so that no error with someone's words in it can get into a log. */
export async function askAI(
	{ AI }: Pick<Cloudflare.Env, "AI">,
	model: Model,
	question: Question,
): Promise<Outcome> {
	let timer: ReturnType<typeof setTimeout> | null = null;
	try {
		const stop = new AbortController();
		const tooSlow = new Promise<"too_slow">((resolve) => {
			timer = setTimeout(() => {
				resolve("too_slow");
				stop.abort();
			}, question.patience ?? usualPatience);
		});
		const given: unknown = await Promise.race([
			AI.run(
				model.name,
				{
					messages: [
						{ role: "system", content: question.instructions },
						{ role: "user", content: question.words },
					],
					max_tokens: question.mostTokens,
					temperature: 0,
					response_format: {
						type: "json_schema",
						json_schema: { ...question.shape, strict: true },
					},
					chat_template_kwargs: { enable_thinking: false },
				},
				{ gateway, signal: stop.signal },
			),
			tooSlow,
		]);
		if (given === "too_slow") {
			return { problem: given, spent: likelyCost(model, question) };
		}
		const { choices, usage }: { choices?: unknown; usage?: unknown } = fieldsOf(given);
		const { neurons }: { neurons?: unknown } = fieldsOf(usage);
		const spent =
			typeof neurons === "number" && neurons > 0
				? Math.ceil(neurons * millionthsForNeuron)
				: likelyCost(model, question);
		const answer = readJson(Array.isArray(choices) ? choices[0] : undefined);
		return answer === undefined ? { problem: "unreadable", spent } : { answer, spent };
	} catch (error) {
		const problem = problemOf(error);
		return { problem, spent: problem === "failed" ? likelyCost(model, question) : 0 };
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Cloudflare's numbers for what it turned down before asking the model, so that it costs nothing.
 * https://developers.cloudflare.com/ai-gateway/reference/troubleshooting/
 */
const noCredit = new Set(["2021", "2052"]);
const refusals = new Set(["2018", "2042", "2049", "3036", "3040", "7003", "7005"]);

function problemOf(error: unknown): Problem {
	const number =
		/^(?:\w+: )*(\d{4}): /.exec(error instanceof Error ? error.message : "")?.[1] ?? "";
	return noCredit.has(number) ? "no_credit" : refusals.has(number) ? "refused" : "failed";
}

function readJson(choice: unknown): object | undefined {
	const { message }: { message?: unknown } = fieldsOf(choice);
	const { content }: { content?: unknown } = fieldsOf(message);
	try {
		const read: unknown = JSON.parse(String(content));
		return typeof read === "object" && read !== null ? read : undefined;
	} catch {
		return undefined;
	}
}

export const fieldsOf = (value: unknown) =>
	typeof value === "object" && value !== null ? { ...value } : {};
