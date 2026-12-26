import { mailProblem, mailUs } from "./mail.ts";

// How often "Log a visit by voice" may be used, and what it may cost. The numbers are in
// cloudflare.config.ts. Each call is counted before the AI is asked, at the most it can cost, and put
// right afterwards. So however many ask at once, no limit is passed.

const limitsOf = (env: Cloudflare.Env) => ({
	each: Number(env.VOICE_A_DAY_EACH) || 0,
	inAll: Number(env.VOICE_A_DAY_IN_ALL) || 0,
	/** In millionths of a dollar, as everything about money here. */
	money: Math.floor((Number(env.VOICE_DOLLARS_A_MONTH) || 0) * 1e6),
});

/** Any limit of 0 switches it off for everyone. */
export const isVoiceOn = (env: Cloudflare.Env) =>
	Boolean(env.AI) && Object.values(limitsOf(env)).every((limit) => limit > 0);

const everyone = "coalesce(person_id, '') = ''";

/** Lets go of days that are over. What each month cost says nothing about anyone, so it stays. */
export const forgetVoice = (db: D1Database, today = new Date().toISOString().slice(0, 10)) =>
	["voice_counts", "voice_alarms"].map((table) =>
		db.prepare(`DELETE FROM ${table} WHERE period < ? AND length(period) = 10`).bind(today),
	);

/** One call that was counted. The day and the month are those it began in. */
export type Counted = { personId: string; day: string; month: string; most: number };

/**
 * Counts one more call, unless a limit says no, and then says whose. It is one statement, and the
 * database runs one at a time, so nobody can come between looking and counting.
 */
export async function countVoice(env: Cloudflare.Env, personId: string, most: number) {
	const { each, inAll, money } = limitsOf(env);
	const day = new Date().toISOString().slice(0, 10);
	const month = day.slice(0, 7);
	const results = await env.DB.batch<{ used: number }>([
		...forgetVoice(env.DB, day),
		env.DB.prepare(
			`INSERT INTO voice_counts (person_id, period, used)
			SELECT * FROM (SELECT ?1, ?2, 1 UNION ALL SELECT NULL, ?2, 1 UNION ALL SELECT NULL, ?3, ?4)
			WHERE NOT EXISTS (SELECT 1 FROM voice_counts
					WHERE coalesce(person_id, '') = ?1 AND period = ?2 AND used >= ?5)
				AND NOT EXISTS (SELECT 1 FROM voice_counts WHERE ${everyone} AND period = ?2 AND used >= ?6)
				AND ?4 + coalesce((SELECT used FROM voice_counts WHERE ${everyone} AND period = ?3), 0) <= ?7
			ON CONFLICT (coalesce(person_id, ''), period) DO UPDATE SET used = used + excluded.used`,
		).bind(personId, day, month, most, each, inAll, money),
		env.DB.prepare(
			"SELECT used FROM voice_counts WHERE coalesce(person_id, '') = ? AND period = ?",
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
export async function settleVoice(
	db: D1Database,
	{ personId, day, month, most }: Counted,
	spent: number,
) {
	const change = db.prepare(
		"UPDATE voice_counts SET used = max(0, used - ?3) WHERE coalesce(person_id, '') = ?1 AND period = ?2",
	);
	await db.batch([
		change.bind("", month, most - spent),
		...(spent === 0 ? [change.bind(personId, day, 1), change.bind("", day, 1)] : []),
	]);
}

const letters = {
	day: {
		subject: "Logging by voice is near today’s limit",
		text: "Four fifths of what everyone together may use today, in UTC, is used. At the limit, the ordinary form opens instead, until tomorrow.",
	},
	month: {
		subject: "Logging by voice is near this month’s limit",
		text: "Four fifths of what it may cost this month, in UTC, is spent. At the limit, the ordinary form opens instead, until next month.",
	},
	credit: {
		subject: "Logging by voice has no credit left",
		text: "Cloudflare turned it down because the credit paid in advance has run out. The ordinary form opens instead. Add credit under AI, AI Gateway in Cloudflare’s dashboard, or leave it off. If it goes on, this comes once a day.",
	},
};
const more =
	"\n\nThe limits are in server/cloudflare.config.ts, and docs/architecture.md says how to change them. This is the only email about it for now.";

/** Emails us once a day, or once a month, about each of these. */
async function tell(env: Cloudflare.Env, what: keyof typeof letters, period: string) {
	const { meta } = await env.DB.prepare(
		"INSERT INTO voice_alarms (what, period) VALUES (?, ?) ON CONFLICT DO NOTHING",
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
		await env.DB.prepare("DELETE FROM voice_alarms WHERE what = ? AND period = ?")
			.bind(what, period)
			.run();
	}
}

export const tellOfNoCredit = (env: Cloudflare.Env, { day }: Counted) => tell(env, "credit", day);

/** Looks whether everyone together has used most of a day or a month. */
export async function tellOfLimits(env: Cloudflare.Env, { day, month }: Counted) {
	const { inAll, money } = limitsOf(env);
	const { results } = await env.DB.prepare(
		`SELECT period, used FROM voice_counts WHERE ${everyone} AND period IN (?, ?)`,
	)
		.bind(day, month)
		.all<{ period: string; used: number }>();
	const isNear = (period: string, limit: number) =>
		results.some((row) => row.period === period && row.used >= limit * 0.8);
	if (isNear(day, inAll)) {
		await tell(env, "day", day);
	}
	if (isNear(month, money)) {
		await tell(env, "month", month);
	}
}
