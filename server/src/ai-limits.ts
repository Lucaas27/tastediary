import type { Outcome } from "./ai.ts";
import { mailProblem, mailUs } from "./mail.ts";

// How often a feature that asks the AI may be used, and what it may cost. The numbers are in
// cloudflare.config.ts. Each call is counted before the AI is asked, at the most it can cost, and put
// right afterwards. So however many ask at once, no limit is passed.

type Letter = { subject: string; text: string };
/** Each feature has its own numbers, tables and emails, so that one can't use up what another has. */
export type Feature = {
	/** Its name among those we can switch off on the page for reports. */
	name: "voice" | "order";
	/** As they stand in the settings. */
	limits: (env: Cloudflare.Env) => { each: string; inAll: string; dollars: string };
	/** Never from outside, because they go into the database's words as they are. */
	tables: { counts: "voice_counts" | "order_counts"; alarms: "voice_alarms" | "order_alarms" };
	letters: Record<"day" | "month" | "credit", Letter>;
};

export function limitsOf({ limits }: Feature, env: Cloudflare.Env) {
	const { each, inAll, dollars } = limits(env);
	return {
		each: Number(each) || 0,
		inAll: Number(inAll) || 0,
		/** In millionths of a dollar, as everything about money here. */
		money: Math.floor((Number(dollars) || 0) * 1e6),
	};
}

/** Any limit of 0 switches it off for everyone, and then only a deploy can switch it on. */
export const hasLimits = (feature: Feature, env: Cloudflare.Env) =>
	Boolean(env.AI) && Object.values(limitsOf(feature, env)).every((limit) => limit > 0);

/** Whether people can use it: it has limits, and we didn't switch it off. */
export const isOn = async (feature: Feature, env: Cloudflare.Env) =>
	hasLimits(feature, env) &&
	(await env.DB.prepare("SELECT 1 FROM switched_off WHERE feature = ?")
		.bind(feature.name)
		.first()) === null;

const everyone = "coalesce(person_id, '') = ''";

/** Lets go of days that are over. What each month cost says nothing about anyone, so it stays. */
export const forgetUses = (
	{ tables }: Feature,
	db: D1Database,
	today = new Date().toISOString().slice(0, 10),
) =>
	[tables.counts, tables.alarms].map((table) =>
		db.prepare(`DELETE FROM ${table} WHERE period < ? AND length(period) = 10`).bind(today),
	);

/** One call that was counted. The day and the month are those it began in. */
export type Counted = { personId: string; day: string; month: string; most: number };

/**
 * Counts one more call, unless a limit says no, and then says whose. It is one statement, and the
 * database runs one at a time, so nobody can come between looking and counting.
 */
export async function countUse(
	feature: Feature,
	env: Cloudflare.Env,
	personId: string,
	most: number,
) {
	const { each, inAll, money } = limitsOf(feature, env);
	const { counts } = feature.tables;
	const day = new Date().toISOString().slice(0, 10);
	const month = day.slice(0, 7);
	const results = await env.DB.batch<{ used: number }>([
		...forgetUses(feature, env.DB, day),
		env.DB.prepare(
			`INSERT INTO ${counts} (person_id, period, used)
			SELECT * FROM (SELECT ?1, ?2, 1 UNION ALL SELECT NULL, ?2, 1 UNION ALL SELECT NULL, ?3, ?4)
			WHERE NOT EXISTS (SELECT 1 FROM ${counts}
					WHERE coalesce(person_id, '') = ?1 AND period = ?2 AND used >= ?5)
				AND NOT EXISTS (SELECT 1 FROM ${counts} WHERE ${everyone} AND period = ?2 AND used >= ?6)
				AND ?4 + coalesce((SELECT used FROM ${counts} WHERE ${everyone} AND period = ?3), 0) <= ?7
			ON CONFLICT (coalesce(person_id, ''), period) DO UPDATE SET used = used + excluded.used`,
		).bind(personId, day, month, most, each, inAll, money),
		env.DB.prepare(
			`SELECT used FROM ${counts} WHERE coalesce(person_id, '') = ? AND period = ?`,
		).bind(personId, day),
	]);
	const counted: Counted = { personId, day, month, most };
	if (results.at(-2)?.meta.changes) {
		return { counted };
	}
	const mine = results.at(-1)?.results[0]?.used ?? 0;
	return { counted, refused: mine >= each ? ("you" as const) : ("everyone" as const) };
}

/** Puts in what it really cost. A call that cost nothing doesn't count at all. */
async function settleUse(
	{ tables }: Feature,
	db: D1Database,
	{ personId, day, month, most }: Counted,
	spent: number,
) {
	const change = db.prepare(
		`UPDATE ${tables.counts} SET used = max(0, used - ?3) WHERE coalesce(person_id, '') = ?1 AND period = ?2`,
	);
	await db.batch([
		change.bind("", month, most - spent),
		...(spent === 0 ? [change.bind(personId, day, 1), change.bind("", day, 1)] : []),
	]);
}

const more =
	"\n\nThe limits are in server/cloudflare.config.ts, and docs/architecture.md says how to change them. This is the only email about it for now.";

/** Emails us once a day, or once a month, about each of these. */
async function tell(
	{ tables, letters }: Feature,
	env: Cloudflare.Env,
	what: keyof Feature["letters"],
	period: string,
) {
	const { meta } = await env.DB.prepare(
		`INSERT INTO ${tables.alarms} (what, period) VALUES (?, ?) ON CONFLICT DO NOTHING`,
	)
		.bind(what, period)
		.run();
	if (!meta.changes) {
		return;
	}
	const { subject, text } = letters[what];
	try {
		await mailUs(env, { subject, text: text + more });
	} catch (error) {
		console.error(mailProblem(error));
		// So that the next one tries again.
		await env.DB.prepare(`DELETE FROM ${tables.alarms} WHERE what = ? AND period = ?`)
			.bind(what, period)
			.run();
	}
}

const tellOfNoCredit = (feature: Feature, env: Cloudflare.Env, { day }: Counted) =>
	tell(feature, env, "credit", day);

/** Looks whether everyone together has used most of a day or a month. */
export async function tellOfLimits(feature: Feature, env: Cloudflare.Env, { day, month }: Counted) {
	const { inAll, money } = limitsOf(feature, env);
	const { results } = await env.DB.prepare(
		`SELECT period, used FROM ${feature.tables.counts} WHERE ${everyone} AND period IN (?, ?)`,
	)
		.bind(day, month)
		.all<{ period: string; used: number }>();
	const isNear = (period: string, limit: number) =>
		results.some((row) => row.period === period && row.used >= limit * 0.8);
	if (isNear(day, inAll)) {
		await tell(feature, env, "day", day);
	}
	if (isNear(month, money)) {
		await tell(feature, env, "month", month);
	}
}

/** Puts the counts right once the AI has answered, and emails us if a limit is near. */
export async function settle(
	feature: Feature,
	env: Cloudflare.Env,
	counted: Counted,
	outcome: Outcome,
) {
	await settleUse(feature, env.DB, counted, outcome.spent);
	if ("problem" in outcome && outcome.problem === "no_credit") {
		await tellOfNoCredit(feature, env, counted);
	}
	await tellOfLimits(feature, env, counted);
}
