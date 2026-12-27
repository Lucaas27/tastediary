import { freeLimits, usageToday } from "./cloudflare-usage.ts";
import type { Usage } from "./cloudflare-usage.ts";
import { mailProblem, mailUs } from "./mail.ts";

// Whether what should run does, for the Health page, and emails to us before a free limit is reached.

const anHour = 60 * 60;
const aDay = 24 * anHour;

export type Job = "minute" | "daily";
/** Writes down that one of our own jobs went well. */
export const wentWell = (db: D1Database, job: Job) =>
	db
		.prepare(
			`INSERT INTO job_runs (job, ok_at) VALUES (?, unixepoch())
			ON CONFLICT (job) DO UPDATE SET ok_at = excluded.ok_at`,
		)
		.bind(job)
		.run();

/** Counts a notification that wasn't sent. Apple's names for a problem are one word, such as BadTopic. */
export async function countProblem(db: D1Database, error: unknown) {
	const said = error instanceof Error ? error.message : "";
	const reason = /^Apple refused a notification: (\w{1,40})$/.exec(said)?.[1] ?? "Not sent";
	await db
		.prepare(
			`INSERT INTO notice_problems (day, reason) VALUES (date('now'), ?)
			ON CONFLICT (day, reason) DO UPDATE SET times = times + 1`,
		)
		.bind(reason)
		.run();
}

/** Lets go of what is too old to say anything. */
export const forgetRuns = (db: D1Database) => [
	db.prepare("DELETE FROM notice_problems WHERE day < date('now', '-30 days')"),
	db.prepare("DELETE FROM usage_alarms WHERE period < strftime('%Y-%m', 'now', '-1 month')"),
];

/** What Health asks of the database. */
export const howItRuns = `SELECT
	(SELECT count(*) FROM reports WHERE handled_at IS NULL) AS reports,
	(SELECT min(created_at) FROM reports WHERE handled_at IS NULL) AS oldest,
	(SELECT count(*) FROM photo_checks WHERE state = 'waiting' AND due_at IS NOT NULL
		AND since <= unixepoch() - ${anHour} AND EXISTS (SELECT 1 FROM photo_checking)) AS photos,
	(SELECT ok_at FROM job_runs WHERE job = 'minute') AS minute,
	(SELECT ok_at FROM job_runs WHERE job = 'daily') AS daily,
	(SELECT coalesce(sum(times), 0) FROM notice_problems WHERE day > date('now', '-7 days')) AS notices,
	(SELECT group_concat(reason, ', ') FROM (SELECT DISTINCT reason FROM notice_problems
		WHERE day > date('now', '-7 days') ORDER BY reason)) AS reasons`;

/** How many devices used each version of the app in the last 30 days. Never whose they are. */
export const versionsInUse = `SELECT app_version AS version, count(*) AS devices FROM sessions
	WHERE last_used_at > unixepoch() - ${30 * aDay} GROUP BY app_version`;

/** The jobs that run on GitHub, and after how long one is late. */
const onGitHub = { backup: "backup.yml", places: "places.yml" };
export const lateAfter = {
	// Written every ten minutes.
	minute: anHour / 2,
	// Three times a day.
	daily: 10 * anHour,
	backup: 30 * anHour,
	// Once a month.
	places: 33 * aDay,
};
const patience = 5000;

/** When a job on GitHub last went well, in seconds, or nothing if GitHub doesn't say. Our code is public, so it needs no key. */
async function lastOnGitHub(workflow: string) {
	try {
		const response = await fetch(
			`https://api.github.com/repos/Lucaas27/tastediary/actions/workflows/${workflow}/runs?status=success&branch=main&per_page=1`,
			{
				headers: { Accept: "application/vnd.github+json", "User-Agent": "TasteDiary" },
				signal: AbortSignal.timeout(patience),
			},
		);
		const answer: { workflow_runs?: Array<{ updated_at?: string }> } = await response.json();
		const at = Date.parse(answer.workflow_runs?.[0]?.updated_at ?? "");
		return Number.isNaN(at) ? undefined : at / 1000;
	} catch {
		return undefined;
	}
}
export async function lastRunsOnGitHub() {
	const [backup, places] = await Promise.all([
		lastOnGitHub(onGitHub.backup),
		lastOnGitHub(onGitHub.places),
	]);
	return { backup, places };
}

type Limit = keyof typeof freeLimits;
const near = 0.8;
const limits: Array<{ what: Limit; said: string; isDaily: boolean }> = [
	{ what: "requests", said: "requests today", isDaily: true },
	{ what: "rowsRead", said: "rows that the database may read today", isDaily: true },
	{ what: "rowsWritten", said: "rows that the database may write today", isDaily: true },
	{ what: "bytes", said: "space for photos and other files", isDaily: false },
];
/** Emails us when most of a free limit is used: once a day, or once a month for the files. */
export async function tellOfUsage(env: Cloudflare.Env, now = new Date()) {
	const usage = await usageToday(env, now);
	if (!usage || usage === "no key") {
		return;
	}
	for (const limit of limits.filter(({ what }) => usage[what] >= freeLimits[what] * near)) {
		// One after the other, so that a problem with one leaves the rest for next time.
		await tellOf(env, usage, limit, now);
	}
}
async function tellOf(
	env: Cloudflare.Env,
	usage: Usage,
	{ what, said, isDaily }: (typeof limits)[number],
	now: Date,
) {
	const period = now.toISOString().slice(0, isDaily ? 10 : 7);
	const { meta } = await env.DB.prepare(
		"INSERT INTO usage_alarms (what, period) VALUES (?, ?) ON CONFLICT DO NOTHING",
	)
		.bind(what, period)
		.run();
	if (!meta.changes) {
		return;
	}
	const percent = Math.floor((usage[what] / freeLimits[what]) * 100);
	try {
		await mailUs(env, {
			subject: `${percent}% of a free Cloudflare limit is used`,
			text: `Our account has used ${percent}% of the free ${said}. At 100% Cloudflare may refuse more${isDaily ? " until midnight UTC" : ", or charge for it"}. Health on the page for reports shows all of them. This is the only email about this one ${isDaily ? "today" : "this month"}.`,
		});
	} catch (error) {
		console.error(mailProblem(error));
		// So that the next check tries again.
		await env.DB.prepare("DELETE FROM usage_alarms WHERE what = ? AND period = ?")
			.bind(what, period)
			.run();
	}
}
