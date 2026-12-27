import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { countUse, isOn, settle, tellOfLimits } from "./ai-limits.ts";
import { askAI, mostItCosts, reader } from "./ai.ts";
import { notTooManyPages } from "./not-too-often.ts";
import { whatToOrder } from "./order-limits.ts";
import {
	hasChoice,
	hasTaste,
	orderFrom,
	picksFrom,
	questionAbout,
	readMenu,
} from "./order-picks.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// "What should I order?": the phone sends the words of a menu and a short summary of someone's taste, and
// gets a few dishes from that menu. Nothing of either is kept, logged or put in an error. Only a 200 has
// suggestions in it. It is never advice about allergies.

export const order = new Hono<SignedIn>();

/** Whether to show the button. Anyone may ask. It says nothing else, and reads only the settings. */
order.get("/what-to-order", notTooManyPages, noStore, (c) =>
	c.json({ on: isOn(whatToOrder, c.env) }),
);

/** The most that may be sent, in letters that take three bytes each, fits well inside. */
const largestBody = 128 * 1024;

order.post(
	"/what-to-order",
	noStore,
	signedIn,
	async (c, next) => {
		if (!isOn(whatToOrder, c.env)) {
			return c.json({ error: "off" }, 503);
		}
		const { success } = await c.env.ORDER_LIMIT.limit({ key: c.get("personId") });
		return success ? next() : c.json({ error: "too-fast" }, 429);
	},
	bodyLimit({
		maxSize: largestBody,
		onError: (c) => c.json({ error: "invalid_order" }, 400),
	}),
	async (c) => {
		const sent = orderFrom(await c.req.json().catch(() => undefined));
		if (!sent) {
			return c.json({ error: "invalid_order" }, 400);
		}
		if (!hasTaste(sent)) {
			return c.json({ error: "no_taste" }, 422);
		}
		const read = readMenu(sent);
		if (!hasChoice(read)) {
			return c.json({ error: "no_match" }, 422);
		}
		const question = questionAbout(sent, read);
		const { counted, refused } = await countUse(
			whatToOrder,
			c.env,
			c.get("personId"),
			mostItCosts(reader, question),
		);
		if (refused) {
			c.executionCtx.waitUntil(quietly(tellOfLimits(whatToOrder, c.env, counted)));
			return c.json({ error: refused }, 429);
		}
		const asked = askAI(c.env, reader, question);
		// Also when the phone has hung up meanwhile.
		c.executionCtx.waitUntil(
			asked.then((outcome) => quietly(settle(whatToOrder, c.env, counted, outcome))),
		);
		const outcome = await asked;
		const suggested = "answer" in outcome ? picksFrom(outcome.answer, sent, read) : undefined;
		if (!suggested) {
			// Not an error, because Cloudflare emails us about those. The words are fixed: see `Problem`.
			console.warn(
				`No dishes were suggested: ${"problem" in outcome ? outcome.problem : "wrong_shape"}`,
			);
			return c.json({ error: "failed" }, 503);
		}
		return suggested.picks.length > 0 ? c.json(suggested) : c.json({ error: "no_match" }, 422);
	},
);

/** The phone has its answer by now. If this fails, the call stays counted at the most it could cost. */
const quietly = (work: Promise<void>) =>
	work.catch(() => console.error("The counts for What should I order? weren’t put right"));
