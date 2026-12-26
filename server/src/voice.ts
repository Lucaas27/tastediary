import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { askAI, mostItCosts, reader } from "./ai.ts";
import type { Outcome } from "./ai.ts";
import { notTooManyPages } from "./not-too-often.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";
import {
	countVoice,
	isVoiceOn,
	settleVoice,
	tellOfLimits,
	tellOfNoCredit,
} from "./voice-limits.ts";
import type { Counted } from "./voice-limits.ts";
import { questionAbout, saidFrom, visitFrom } from "./voice-visit.ts";

// "Log a visit by voice": the phone sends the words it heard, and gets the form filled in. Nothing of
// either is kept, logged or put in an error. For every answer but a 200, the phone opens the ordinary form
// with the words in the note.

export const voice = new Hono<SignedIn>();

/**
 * Whether to show the microphone. It works without an account, so that the app can say that voice needs
 * one. It says nothing else, and reads only the settings.
 */
voice.get("/voice", notTooManyPages, noStore, (c) => c.json({ on: isVoiceOn(c.env) }));

/** The most that may be sent, in letters that take three bytes each, fits well inside. */
const largestBody = 48 * 1024;

voice.post(
	"/voice",
	noStore,
	signedIn,
	async (c, next) => {
		if (!isVoiceOn(c.env)) {
			return c.json({ error: "off" }, 503);
		}
		const { success } = await c.env.VOICE_LIMIT.limit({ key: c.get("personId") });
		return success ? next() : c.json({ error: "too-fast" }, 429);
	},
	bodyLimit({
		maxSize: largestBody,
		onError: (c) => c.json({ error: "invalid_voice" }, 400),
	}),
	async (c) => {
		const said = saidFrom(await c.req.json().catch(() => undefined));
		if (!said) {
			return c.json({ error: "invalid_voice" }, 400);
		}
		const question = questionAbout(said);
		const { counted, refused } = await countVoice(
			c.env,
			c.get("personId"),
			mostItCosts(reader, question),
		);
		if (refused) {
			c.executionCtx.waitUntil(quietly(tellOfLimits(c.env, counted)));
			return c.json({ error: refused }, 429);
		}
		const asked = askAI(c.env, reader, question);
		// Also when the phone has hung up meanwhile.
		c.executionCtx.waitUntil(asked.then((outcome) => quietly(settle(c.env, counted, outcome))));
		const outcome = await asked;
		const visit = "answer" in outcome ? visitFrom(outcome.answer, said) : undefined;
		if (!visit) {
			// Not an error, because Cloudflare emails us about those. The words are fixed: see `Problem`.
			console.warn(
				`A visit wasn’t filled in by voice: ${"problem" in outcome ? outcome.problem : "wrong_shape"}`,
			);
			return c.json({ error: "failed" }, 503);
		}
		return c.json(visit);
	},
);

async function settle(env: Cloudflare.Env, counted: Counted, outcome: Outcome) {
	await settleVoice(env.DB, counted, outcome.spent);
	if ("problem" in outcome && outcome.problem === "no_credit") {
		await tellOfNoCredit(env, counted);
	}
	await tellOfLimits(env, counted);
}

/** The phone has its answer by now. If this fails, the call stays counted at the most it could cost. */
const quietly = (work: Promise<void>) =>
	work.catch(() => console.error("The counts for logging by voice weren’t put right"));
