import { Hono } from "hono";
import type { Context } from "hono";
import { hashOf, newKey } from "./keys.ts";
import { notTooMuch, notTooOften } from "./not-too-often.ts";
import { isSuspended } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";
import { bodyOf, placeFrom, upTo, wordsFrom } from "./surprises.ts";
import type { Place } from "./surprises.ts";
import { isDay, isTime, isWithin, staysFor, timeInUK } from "./surprise-times.ts";

// Planned visits. The phone keeps them, and an account has a copy, as it has of the diary. A link shows
// one to someone who was invited, in the app or on the page in `plan-page.ts`, without an account.
// Nothing here is logged, because it is what people wrote: see `log.ts`.

/** Only guards against misuse. */
const mostPlans = 500;
const mostLinks = 50;
const mostPeople = 50;
const longestName = 100;
/** A year, and a little more for a phone whose clock is ahead. The app decides what someone may pick. */
const furthest = 370;

type Plan = {
	place: Place;
	/** In UK time, like 2027-01-07 and 19:30. */
	on: string;
	at: string;
	people: Array<string>;
	/** Who sent it, for one that came from someone else's link. */
	from?: string;
};
/** `starts` is in seconds, as in the database. */
type Row = { id: string; body: string; starts: number };
/** What someone who was invited gets. */
export type PlanSeen = Pick<Plan, "place" | "on" | "at"> & {
	id: string;
	from: string;
	ends: string;
};

export const plans = new Hono<SignedIn>();
plans.use("/plans/*", noStore);

const smallBody = upTo(16 * 1024);
const tinyBody = upTo(1024);
/** The latest start of a visit whose links no longer work. */
const isOver = (now: number) => Math.floor((now - staysFor) / 1000);

plans.get("/plans", signedIn, async (c) => {
	const { results } = await c.env.DB.prepare(
		"SELECT id, body FROM plans WHERE person_id = ? ORDER BY starts_at, id",
	)
		.bind(c.get("personId"))
		.all<Row>();
	return c.json({ plans: results.map(({ id, body }) => ({ id, ...read(body) })) });
});

/** Saves a new one or a change. Links to it stay, and show what it is now. */
plans.put("/plans/:id", signedIn, notTooMuch, smallBody, async (c) => {
	const id = c.req.param("id");
	const plan = planFrom(await bodyOf(c), Date.now());
	if (!plan || !/^[\w-]{1,100}$/.test(id)) {
		return c.json({ error: "invalid_plan" }, 400);
	}
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO plans (person_id, id, starts_at, body) SELECT ?1, ?2, ?3, ?4
		WHERE EXISTS (SELECT 1 FROM plans WHERE person_id = ?1 AND id = ?2)
			OR (SELECT count(*) FROM plans WHERE person_id = ?1) < ${mostPlans}
		ON CONFLICT (person_id, id) DO UPDATE SET starts_at = excluded.starts_at, body = excluded.body`,
	)
		.bind(c.get("personId"), id, timeInUK(plan.on, plan.at) / 1000, JSON.stringify(plan))
		.run();
	return meta.changes ? c.body(null, 204) : c.json({ error: "too_many_plans" }, 409);
});

plans.delete("/plans/:id", signedIn, notTooMuch, async (c) => {
	await c.env.DB.prepare("DELETE FROM plans WHERE person_id = ? AND id = ?")
		.bind(c.get("personId"), c.req.param("id"))
		.run();
	return c.body(null, 204);
});

/** A code for a link, which nobody gets twice. Earlier links still work. */
plans.post("/plans/:id/links", signedIn, notTooMuch, async (c) => {
	const code = newKey();
	const mine = [c.get("personId"), c.req.param("id")];
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO plan_links (code_hash, person_id, plan_id) SELECT ?3, person_id, id FROM plans
		WHERE person_id = ?1 AND id = ?2 AND starts_at > ?4
			AND (SELECT count(*) FROM plan_links WHERE person_id = ?1 AND plan_id = ?2) < ${mostLinks}`,
	)
		.bind(...mine, await hashOf(code), isOver(Date.now()))
		.run();
	if (meta.changes) {
		return c.json({ code }, 201);
	}
	const plan = await c.env.DB.prepare(
		"SELECT starts_at AS starts FROM plans WHERE person_id = ? AND id = ?",
	)
		.bind(...mine)
		.first<{ starts: number }>();
	return plan && plan.starts > isOver(Date.now())
		? c.json({ error: "too_many_plans" }, 409)
		: c.json({ error: "no_plan" }, 404);
});

/**
 * What a link shows. The code is the proof, so it works without signing in. Names each thing here, and
 * never passes on the whole plan: who else is going isn't for whoever has the link.
 */
plans.post("/plans/look", notTooOften, tinyBody, async (c) => {
	const { code } = await bodyOf(c);
	const found = await findBy(c, code);
	if (!found) {
		// Always the same, so that trying a code tells nobody whether there was ever a plan.
		return c.json({ error: "gone" }, 404);
	}
	const { place, on, at } = read(found.body);
	return c.json({
		id: found.id,
		from: found.from ?? "",
		place,
		on,
		at,
		ends: new Date(found.starts * 1000 + staysFor).toISOString(),
	} satisfies PlanSeen);
});

/** One from someone we stopped is as gone as one that never was. */
async function findBy(c: Context<SignedIn>, code: unknown) {
	if (typeof code !== "string" || !/^[\w-]{43}$/.test(code)) {
		return null;
	}
	return c.env.DB.prepare(
		`SELECT plans.id, body, starts_at AS starts, people.name AS "from"
		FROM plan_links JOIN plans ON plans.person_id = plan_links.person_id AND plans.id = plan_id
		JOIN people ON people.id = plans.person_id
		WHERE code_hash = ? AND starts_at > ? AND NOT ${isSuspended("plans.person_id")}`,
	)
		.bind(await hashOf(code), isOver(Date.now()))
		.first<Row & { from: string | null }>();
}

/** Deletes the links that stopped working. The plans are someone's diary, and stay. */
export const forgetPlanLinks = (db: D1Database, now = Date.now()) =>
	db
		.prepare(
			`DELETE FROM plan_links WHERE EXISTS (SELECT 1 FROM plans
			WHERE plans.person_id = plan_links.person_id AND plans.id = plan_id AND starts_at <= ?)`,
		)
		.bind(isOver(now))
		.run();

/** Only for what this file wrote to the database, which checked it first. */
function read(text: string): Plan {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion
	return JSON.parse(text) as Plan;
}

function planFrom(sent: Awaited<ReturnType<typeof bodyOf>>, now: number): Plan | undefined {
	const { on, at } = sent;
	const place = placeFrom(sent.place);
	const people = Array.isArray(sent.people)
		? sent.people.map((name) => wordsFrom(name, longestName))
		: undefined;
	const from = sent.from === undefined ? undefined : wordsFrom(sent.from, longestName);
	if (
		!place ||
		!people ||
		people.length > mostPeople ||
		!people.every((name) => name !== undefined && name !== "") ||
		(sent.from !== undefined && from === undefined) ||
		typeof on !== "string" ||
		!isDay(on) ||
		!isWithin(on, furthest, now) ||
		typeof at !== "string" ||
		!isTime(at)
	) {
		return undefined;
	}
	return {
		place,
		on,
		at,
		people: people.filter((name) => name !== undefined),
		...(from !== undefined && { from }),
	};
}
