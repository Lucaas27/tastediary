import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { forgetUses } from "../src/ai-limits.ts";
import { askTotals, firstDay, metricsFrom, noteTotals, weekOf } from "../src/metrics.ts";
import { byVoice } from "../src/voice-limits.ts";
import { join, person } from "./people.ts";

const { DB } = env;
const run = async (sql: string, ...values: Array<unknown>) =>
	DB.prepare(sql)
		.bind(...values)
		.run();
const total = async (what: string) =>
	(await DB.prepare("SELECT sum(total) AS n FROM daily_totals WHERE what = ?")
		.bind(what)
		.first<number>("n")) ?? 0;

const longAgo = "unixepoch() - 20 * 86400";
/** Someone with a phone or two, who joined 20 days ago and hasn't been here since. */
async function away(...phones: Array<string>) {
	const id = crypto.randomUUID();
	await run(`INSERT INTO people (id, name, created_at) VALUES (?, 'Sam', ${longAgo})`, id);
	for (const phone of phones) {
		await run(
			`INSERT INTO sessions (key_hash, person_id, last_used_at) VALUES (?, ?, ${longAgo})`,
			phone,
			id,
		);
	}
	await run("DELETE FROM daily_totals");
	return id;
}
const use = async (phone: string) =>
	run("UPDATE sessions SET last_used_at = unixepoch() WHERE key_hash = ?", phone);

beforeEach(async () => {
	await DB.batch(
		["people", "voice_counts", "order_counts", "daily_totals"].map((table) =>
			DB.prepare(`DELETE FROM ${table}`),
		),
	);
});

it("counts someone who comes back once a week, however many phones they use", async () => {
	await away("one", "two");
	await use("one");
	await use("one");
	await use("two");
	expect(await total("came_back")).toBe(1);
});

it("counts someone who signs out and in again once", async () => {
	const id = await away("one");
	await use("one");
	await run("DELETE FROM sessions WHERE key_hash = 'one'");
	expect(await total("came_back")).toBe(0);
	await run("INSERT INTO sessions (key_hash, person_id) VALUES ('new', ?)", id);
	expect(await total("came_back")).toBe(1);
});

it("keeps someone who signs out of only one of their phones", async () => {
	await away("one", "two");
	await use("one");
	await use("two");
	await run("DELETE FROM sessions WHERE key_hash = 'one'");
	expect(await total("came_back")).toBe(1);
});

it("doesn't say that someone new came back", async () => {
	await person("Alex", { isNew: true });
	expect(await total("came_back")).toBe(0);
});

it("takes off a deleted account, and counts it as deleted", async () => {
	const id = await away("one", "two");
	await use("one");
	await use("two");
	await run("DELETE FROM people WHERE id = ?", id);
	expect(await total("came_back")).toBe(0);
	expect(await total("deleted")).toBe(1);
});

it("doesn't count someone who said no to the terms as deleted", async () => {
	await run("INSERT INTO people (id) VALUES ('nobody')");
	await run("DELETE FROM people WHERE id = 'nobody'");
	expect(await total("deleted")).toBe(0);
});

it("keeps what everyone used on a day, and nothing of what one person did", async () => {
	const { id } = await person("Alex");
	await run("INSERT INTO voice_counts (person_id, period, used) VALUES (NULL, '2026-12-20', 7)");
	await run("INSERT INTO voice_counts (person_id, period, used) VALUES (?, '2026-12-20', 5)", id);
	await run("INSERT INTO voice_counts (person_id, period, used) VALUES (NULL, '2026-12', 900)");
	await DB.batch(forgetUses(byVoice, DB, "2026-12-21"));
	expect(await total("voice")).toBe(7);
});

it("notes how things stand, once for each day", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	await person("Kim");
	expect(await join(sam, await alex.link(await alex.make()))).toBe(200);
	await alex.make("Only me");
	await noteTotals(DB).run();
	await noteTotals(DB).run();
	expect(await total("sharing")).toBe(2);
	expect(await total("people")).toBe(
		await DB.prepare(
			`SELECT count(*) AS n FROM people
			WHERE created_at < unixepoch('now', 'start of day', 'weekday 0', '-6 days')`,
		).first("n"),
	);
});

it("begins each week on Monday", () => {
	expect(["2026-12-20", "2026-12-21", "2026-12-27", "2026-12-28"].map(weekOf)).toEqual([
		"2026-12-14",
		"2026-12-21",
		"2026-12-21",
		"2026-12-28",
	]);
});

const sum = (points: Array<{ some: number; of?: number }>, key: "some" | "of" = "some") =>
	points.reduce((all, point) => all + (point[key] ?? 0), 0);

it("asks the database for visits, new people and who stayed", async () => {
	const visit = async (who: string, id: string, createdAt: string) =>
		run(
			`INSERT INTO diary (person_id, id, kind, body, changed_at, seq)
			VALUES (?, ?, 'visit', json_object('createdAt', ?), 0, ?)`,
			who,
			id,
			createdAt,
			id.length,
		);
	const now = new Date();
	const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
	const stayed = await away("one");
	await run("UPDATE people SET created_at = unixepoch() - 40 * 86400");
	await use("one");
	await visit(stayed, "a", ago(0));
	// As the phone's own database writes it.
	await visit(stayed, "bb", ago(39).replace("T", " ").slice(0, 19));
	const quick = await away("three");
	await visit(quick, "a", ago(18));
	const slow = await away("two");
	await visit(slow, "a", ago(2));

	const from = firstDay(now.getTime());
	const answers = await DB.batch<Record<string, string | number | null>>(
		askTotals(from).map(({ sql, params = [] }) => DB.prepare(sql).bind(...params)),
	);
	const { stayed: months, weekly } = metricsFrom(
		answers.map(({ results }) => results),
		{ weeks: 8, months: 4 },
	);
	expect(months).toHaveLength(1);
	expect(months[0]).toMatchObject({ some: 1, of: 1 });
	expect(sum(weekly.visits.points)).toBe(4);
	expect(sum(weekly.joined.points)).toBe(3);
	expect([sum(weekly.logged.points), sum(weekly.logged.points, "of")]).toEqual([2, 3]);
});

const on = (day: string, what: string, howMany: number) => ({ day, what, total: howMany });
it("compares with the same days of last week, and says nothing about weeks it didn't count", () => {
	const metrics = metricsFrom(
		[
			[
				on("2026-12-14", "voice", 4),
				on("2026-12-16", "voice", 6),
				on("2026-12-18", "voice", 50),
				on("2026-12-21", "voice", 15),
				on("2026-12-14", "came_back", 3),
				on("2026-12-15", "came_back", -1),
				on("2026-12-20", "people", 9),
			],
			[{ today: "2026-12-23", people: 12, sharing: 5, counted: "2026-12-14", began: "2026-12-01" }],
		],
		{ weeks: 8, months: 4 },
	);
	expect(metrics.weekly.voice).toEqual({
		points: [
			{ start: "2026-12-14", some: 60 },
			{ start: "2026-12-21", some: 15 },
		],
		before: 10,
	});
	expect(metrics.back).toEqual([
		{ start: "2026-12-14", some: 2, of: 9 },
		{ start: "2026-12-21", some: 0, of: 12 },
	]);
	// Those who joined last week haven't all had a week yet.
	expect(metrics.weekly.logged.points.map(({ start }) => start)).toEqual([
		"2026-11-30",
		"2026-12-07",
	]);
});
