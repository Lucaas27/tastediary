import type { Row } from "./safety-lists.ts";

// How much the app is used, for the Metrics page. Everything here is a number of people or of times, and
// nothing says whose. Weeks begin on Monday, in UTC. `migrations/0035_daily_totals.sql` says what the
// database counts by itself. The rest is counted from what is there when the page opens, so what someone
// deleted isn't in it.

const aDay = 24 * 60 * 60 * 1000;
const dayAt = (time: number) => new Date(time).toISOString().slice(0, 10);
const timeOf = (day: string) => Date.parse(`${day}T00:00:00Z`);
const daysAfter = (day: string, days: number) => dayAt(timeOf(day) + days * aDay);
/** The Monday of the week that a day is in. */
export const weekOf = (day: string) =>
	daysAfter(day, -((new Date(timeOf(day)).getUTCDay() + 6) % 7));

const thisWeek = "unixepoch('now', 'start of day', 'weekday 0', '-6 days')";
const peopleBefore = `(SELECT count(*) FROM people WHERE created_at < ${thisWeek})`;
const sharing = `(SELECT count(DISTINCT person_id) FROM list_people AS mine WHERE joined_at IS NOT NULL
	AND EXISTS (SELECT 1 FROM list_people AS other WHERE other.list_id = mine.list_id
		AND other.person_id <> mine.person_id AND other.joined_at IS NOT NULL))`;

/** Writes down how things stand today, for those that nothing else could tell later. */
export const noteTotals = (db: D1Database) =>
	db.prepare(`INSERT INTO daily_totals (day, what, total)
		SELECT date('now'), 'people', ${peopleBefore} UNION ALL SELECT date('now'), 'sharing', ${sharing}
		WHERE true ON CONFLICT (day, what) DO UPDATE SET total = excluded.total`);

/** When a visit was added, by the phone's clock. */
const added = "json_extract(body, '$.createdAt')";
const today = "date('now')";
const everyones = "person_id IS NULL AND length(period) = 10";

/** What Metrics asks of the database, from a day on. */
export const askTotals = (from: string) => [
	{
		// What each day used is in a table of its own until it is let go of.
		sql: `SELECT day, what, total FROM daily_totals WHERE day >= ?1
			UNION ALL SELECT period, 'voice', used FROM voice_counts WHERE ${everyones}
			UNION ALL SELECT period, 'order', used FROM order_counts WHERE ${everyones}`,
		params: [from],
	},
	{
		sql: `SELECT ${today} AS today, ${peopleBefore} AS people, ${sharing} AS sharing,
			(SELECT min(day) FROM daily_totals) AS counted,
			(SELECT date(min(created_at), 'unixepoch') FROM people) AS began`,
	},
	{
		sql: `SELECT date(created_at, 'unixepoch') AS day, count(*) AS joined,
			sum(EXISTS (SELECT 1 FROM diary WHERE person_id = people.id AND kind = 'visit'
				AND body IS NOT NULL AND unixepoch(${added}) < people.created_at + 7 * 86400)) AS logged
			FROM people WHERE created_at >= unixepoch(?1) GROUP BY 1`,
		params: [from],
	},
	{
		sql: `SELECT date(${added}) AS day, count(*) AS visits FROM diary
			WHERE kind = 'visit' AND body IS NOT NULL AND date(${added}) BETWEEN ?1 AND ${today} GROUP BY 1`,
		params: [from],
	},
	{
		sql: `SELECT strftime('%Y-%m', created_at, 'unixepoch') AS month, count(*) AS joined,
			sum(EXISTS (SELECT 1 FROM sessions WHERE person_id = people.id
				AND last_used_at >= people.created_at + 30 * 86400)) AS stayed
			FROM people WHERE created_at <= unixepoch('now', '-30 days') GROUP BY 1 ORDER BY 1 DESC LIMIT 12`,
	},
];

/** How many weeks can be shown, and how many months for the chart of those who stayed. */
export const spans = [
	{ weeks: 8, months: 4, name: "8 weeks" },
	{ weeks: 26, months: 6, name: "6 months" },
	{ weeks: 52, months: 12, name: "1 year" },
];
/** Where to begin asking. A week more than is shown, for the change since the week before. */
export const firstDay = (now: number) => daysAfter(weekOf(dayAt(now)), -52 * 7);

/** One bar. `of` is everyone it could have been, where that is known. */
export type Point = { start: string; some: number; of?: number };
/** `before` is the same days of the last week, if they were counted. */
export type Series = { points: Array<Point>; before?: number };
export const names = {
	joined: "New people",
	logged: "Logged a visit in their first week",
	visits: "Visits logged",
	sharing: "People sharing a list",
	voice: "Voice used",
	order: "What should I order? used",
	deleted: "Accounts deleted",
};
export type Weekly = keyof typeof names;
export type Metrics = { back: Array<Point>; stayed: Array<Point>; weekly: Record<Weekly, Series> };

/** Puts the answers to `askTotals` together, for the last so many weeks and months. */
export function metricsFrom(
	[totals = [], [now = {}] = [], people = [], visits = [], months = []]: Array<Array<Row>>,
	{ weeks, months: mostMonths }: { weeks: number; months: number },
): Metrics {
	const day = String(now.today);
	const current = weekOf(day);
	const values = new Map<string, number>();
	for (const row of totals) {
		const key = `${row.what} ${row.day}`;
		values.set(key, (values.get(key) ?? 0) + Number(row.total));
	}
	for (const row of people) {
		values.set(`joined ${row.day}`, Number(row.joined));
		values.set(`logged ${row.day}`, Number(row.logged));
	}
	for (const row of visits) {
		values.set(`visits ${row.day}`, Number(row.visits));
	}
	for (const what of ["people", "sharing"] as const) {
		values.set(`${what} ${day}`, Number(now[what] ?? 0));
	}

	const all = Array.from({ length: weeks }, (_, index) =>
		daysAfter(current, (index - weeks + 1) * 7),
	);
	/** The weeks since something began, because a zero before that would be wrong. */
	const since = (first: Row[string] | undefined) =>
		all.filter((week) => week >= weekOf(String(first ?? day)));
	const daysOf = (week: string, many = 7) =>
		Array.from({ length: many }, (_, index) => daysAfter(week, index));
	const sum = (what: string, week: string, many?: number) =>
		daysOf(week, many).reduce((total, one) => total + (values.get(`${what} ${one}`) ?? 0), 0);
	/** How it stood on the last of those days that says so. */
	const latest = (what: string, week: string, many?: number) =>
		values.get(
			`${what} ${daysOf(week, many).findLast((one) => values.has(`${what} ${one}`)) ?? ""}`,
		);

	const lastWeek = daysAfter(current, -7);
	const soFar = (timeOf(day) - timeOf(current)) / aDay + 1;
	const series = (
		what: Weekly,
		first: Row[string] | undefined,
		count: (what: string, week: string, many?: number) => number | undefined = sum,
	): Series => ({
		points: since(first).map((start) => ({ start, some: count(what, start) ?? 0 })),
		before: String(first ?? day) <= lastWeek ? count(what, lastWeek, soFar) : undefined,
	});
	const { counted, began } = now;
	return {
		back: since(counted).map((start) => ({
			start,
			some: Math.max(0, sum("came_back", start)),
			of: latest("people", start),
		})),
		stayed: months
			.slice(0, mostMonths)
			.map(({ month, joined, stayed }) => ({
				start: `${month}-01`,
				some: Number(stayed),
				of: Number(joined),
			}))
			.toReversed(),
		weekly: {
			joined: series("joined", began),
			logged: {
				// Only once everyone who joined in a week has had one.
				points: since(began)
					.filter((start) => start < lastWeek)
					.map((start) => ({ start, some: sum("logged", start), of: sum("joined", start) })),
			},
			visits: series("visits", began),
			sharing: series("sharing", counted, latest),
			voice: series("voice", counted),
			order: series("order", counted),
			deleted: series("deleted", counted),
		},
	};
}
