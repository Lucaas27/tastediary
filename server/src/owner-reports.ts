import { howItRuns, lastRunsOnGitHub, versionsInUse } from "./what-runs.ts";
import { listPage, listsPage } from "./lists-page.ts";
import type { Seen } from "./lists-page.ts";
import { openPhoto } from "./photo-checks.ts";
import { forOutsiders } from "./public-lists.ts";
import { hasLimits, isOn, limitsOf } from "./ai-limits.ts";
import { usageToday } from "./cloudflare-usage.ts";
import { healthPage, servicesPage } from "./health-page.ts";
import { askTotals, firstDay, metricsFrom, spans } from "./metrics.ts";
import { isWeekly, metricsPage, weeklyPage } from "./metrics-page.ts";
import { whatToOrder } from "./order-limits.ts";
import { areSurprisesSet, hasSurprises } from "./surprises.ts";
import { byVoice } from "./voice-limits.ts";
import { Hono } from "hono";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteRemoved, saveHeld, saveHeldOf } from "./held.ts";
import { newKey } from "./keys.ts";
import { callerOf } from "./not-too-often.ts";
import {
	bannedPage,
	confirmPage,
	heldPage,
	hiddenPhotoPage,
	homePage,
	isReason,
	lengths,
	longestNote,
	messagePage,
	peoplePage,
	personPage,
	photoPage,
	reportPage,
} from "./owner-page.ts";
import { isSealed, noteOfOwner, seal, settingsOf } from "./owner.ts";
import type { Settings } from "./owner.ts";
import { commands, didNotWork, hasWorked, stepsOf } from "./safety-actions.ts";
import type { Command, Query } from "./safety-actions.ts";
import {
	askedAgain,
	bannedSignIns,
	countLists,
	countPeople,
	heldOf,
	holds,
	inDanger,
	listWith,
	listsNamed,
	openReportsOn,
	peopleNamed,
	peopleOnAPage,
	personWith,
	photoToDecide,
	photosIn,
	reportsAbout,
	reportsThat,
	stranger,
	visitsIn,
	waiting,
	whichPeople,
	withoutAccount,
} from "./safety-lists.ts";
import type { Row } from "./safety-lists.ts";

// The page where the owner handles reports, at an address of its own. What each button does and says is
// in `safety-actions.ts`, which the commands in `server/safety/` share.

type Private = {
	Bindings: Cloudflare.Env;
	Variables: { settings: Settings; note: string; nonce: string };
};
const desk = new Hono<Private>();

/** The answer to anything unknown, the same as the rest of the server gives. */
const nothingHere = (c: Context) => c.json({ error: "not_found" }, 404);

/**
 * Sends what arrives at the page's own address there, and nothing else. Until all of its settings are
 * there, no address is, so this server answers as if there were no such page.
 */
export const ownerReports: MiddlewareHandler<{ Bindings: Cloudflare.Env }> = async (c, next) => {
	const settings = settingsOf(c.env);
	const { hostname } = new URL(c.req.url);
	return settings && hostname.replace(/\.$/, "") === settings.address
		? desk.fetch(c.req.raw, c.env, c.executionCtx)
		: next();
};

/** Before anything else, for every address and method, also those that don't exist. */
desk.use(async (c, next) => {
	const settings = settingsOf(c.env);
	const { protocol } = new URL(c.req.url);
	if (!settings || protocol !== "https:") {
		return nothingHere(c);
	}
	// Checking a signature takes work, so nobody may ask for that without end.
	const { success } = await c.env.PAGE_LIMIT.limit({ key: `reports ${callerOf(c)}` });
	const note = success ? await noteOfOwner(c.req.raw, settings) : undefined;
	if (!note) {
		return nothingHere(c);
	}
	const nonce = newKey();
	c.set("settings", settings);
	c.set("note", note);
	c.set("nonce", nonce);
	await next();
	for (const [name, value] of Object.entries(headersOf(nonce, settings.team))) {
		c.header(name, value);
	}
});

const headersOf = (nonce: string, team: string) => ({
	"Content-Security-Policy": [
		"default-src 'none'",
		`style-src 'nonce-${nonce}'`,
		"img-src 'self' data:",
		"base-uri 'none'",
		// Access sends a form to its sign-in page when the time is up, and browsers count that too.
		`form-action 'self' ${team}`,
		"frame-ancestors 'none'",
	].join("; "),
	"Cache-Control": "no-store, no-transform",
	"Cross-Origin-Opener-Policy": "same-origin",
	"Cross-Origin-Resource-Policy": "same-origin",
	// Not "no-referrer": browsers then send "Origin: null" with our own forms too.
	"Referrer-Policy": "same-origin",
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
	"X-Robots-Tag": "noindex",
});

desk.notFound((c) =>
	c.html(messagePage(c.get("nonce"), "Not found", "There is nothing here any more."), 404),
);
desk.onError((error, c) => {
	console.error(error);
	const nonce = c.get("nonce");
	return nonce
		? c.html(
				messagePage(nonce, "Something went wrong", "Nothing may have changed. Look at the report."),
				500,
			)
		: nothingHere(c);
});

const queryOf =
	(db: D1Database): Query =>
	async (steps) =>
		(await db.batch<Row>(steps.map(({ sql, params = [] }) => db.prepare(sql).bind(...params)))).map(
			({ results }) => results,
		);

desk.get("/", async (c) => {
	const [first = [], alone = [], photos = [], held = [], stopped = [], log = []] = await queryOf(
		c.env.DB,
	)([
		{ sql: waiting },
		{ sql: withoutAccount },
		{ sql: askedAgain },
		{ sql: holds },
		{
			sql: `SELECT people.id, people.name, for_good, since
				FROM suspensions JOIN people ON people.id = person_id ORDER BY since DESC, people.id`,
		},
		{
			sql: `SELECT action, about, done_at, via,
					EXISTS (SELECT 1 FROM photo_checks WHERE id = about) AS is_photo
				FROM safety_log ORDER BY safety_log.id DESC LIMIT 10`,
		},
	]);
	return c.html(
		homePage(c.get("nonce"), {
			waiting: first,
			withoutAccount: alone,
			photos,
			holds: held,
			stopped,
			log,
		}),
	);
});

const forReports = [
	"delete-comment",
	"take-out",
	"rename-list",
	"make-private",
	"remove-photo",
	"close",
	"hold",
	"sent",
	"release",
];
const forPeople = ["suspend", "ban", "lift"];
const forPhotos = ["show-photo", "keep-hidden", "hide-photo"];

type Target = { name: string; command: Command; id: string };
/** Only what this page offers. The other commands stay commands. */
function targetsOf(names: Array<string>, id: string): Array<Target> {
	return names.flatMap((name) => {
		const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
		return command ? [{ name, command, id }] : [];
	});
}

/** Those that would do something now, by the same rule that asks for a yes. */
async function possible(query: Query, targets: Array<Target>) {
	if (targets.length === 0) {
		return [];
	}
	const found = await query(
		targets.map(({ command, id }) => ({ sql: command.look, params: [id] })),
	);
	return targets.flatMap(({ name, command }, index) => {
		const row = found[index]?.[0];
		return row && "will" in command.says(row) ? [name] : [];
	});
}

/** The report, and what is held of it. Either may be gone. */
async function findReport(query: Query, id: string) {
	const [[report] = [], [held] = [], log = []] = await query([
		{ sql: reportsThat("reports.id = ?1"), params: [id] },
		{ sql: `SELECT * FROM (${holds}) WHERE id = ?1`, params: [id] },
		{
			sql: "SELECT action, about, done_at, via FROM safety_log WHERE about = ?1 ORDER BY id DESC",
			params: [id],
		},
	]);
	const personId = report?.person_id;
	return {
		report,
		held,
		log,
		targets: [
			...targetsOf(forReports, id),
			...(typeof personId === "string" ? targetsOf(forPeople, personId) : []),
		],
	};
}

const photosOf = ({ photos }: Row) => (photos ? String(photos).split("\n") : []);

desk.get("/report/:id", async (c) => {
	const id = c.req.param("id");
	const query = queryOf(c.env.DB);
	const { report, held, log, targets } = await findReport(query, id);
	if (!report && !held) {
		return c.notFound();
	}
	return c.html(
		reportPage(c.get("nonce"), {
			id,
			report,
			held,
			log,
			can: await possible(query, targets),
			photos: report ? photosOf(report) : [],
			isGrave: c.req.query("steps") !== undefined,
		}),
	);
});

desk.get("/report/:id/held", async (c) => {
	const id = c.req.param("id");
	const [things = []] = await queryOf(c.env.DB)([{ sql: heldOf, params: [id] }]);
	return things.length > 0 ? c.html(heldPage(c.get("nonce"), id, things)) : c.notFound();
});

/** The file of a photo that was reported. Nothing if it must not be looked at. */
async function reportedPhoto(c: Context<Private>) {
	const id = c.req.param("id") ?? "";
	const nth = c.req.param("nth") ?? "";
	const { report } = await findReport(queryOf(c.env.DB), id);
	const name = report && /^\d{1,2}$/.test(nth) ? photosOf(report)[Number(nth)] : undefined;
	return report && name && report.reason !== inDanger && !report.is_unseen
		? { key: `people/${report.person_id}/reports/${id}/${name}` }
		: undefined;
}

/** The file of a photo that we are to decide about, or did, and only the one that was checked. */
async function askedPhoto(c: Context<Private>) {
	const row = await findPhoto(c);
	return row && !row.is_unseen ? { key: String(row.file), version: row.version } : undefined;
}
async function findPhoto(c: Context<Private>) {
	const [[row] = []] = await queryOf(c.env.DB)([
		{ sql: photoToDecide, params: [c.req.param("id") ?? ""] },
	]);
	return row;
}

desk.get("/report/:id/photos/:nth", async (c) =>
	(await reportedPhoto(c))
		? c.html(photoPage(c.get("nonce"), `/report/${c.req.param("id")}`, `${c.req.path}/file`))
		: c.notFound(),
);
desk.get("/photo/:id/view", async (c) => {
	const back = `/photo/${c.req.param("id")}`;
	return (await askedPhoto(c))
		? c.html(photoPage(c.get("nonce"), back, `${back}/file`))
		: c.notFound();
});

const file =
	(find: (c: Context<Private>) => Promise<{ key: string; version?: Row[string] } | undefined>) =>
	async (c: Context<Private>) => {
		// Only as a picture on our own page, never from another site or as an address someone was sent.
		const isOurs = c.req.header("Sec-Fetch-Site") === "same-origin";
		const found = isOurs ? await find(c) : undefined;
		const photo = found && (await c.env.PHOTOS.get(found.key));
		if (!photo || (found.version && found.version !== photo.version)) {
			return c.notFound();
		}
		return c.body(photo.body, 200, { "Content-Type": "image/jpeg" });
	};
desk.get("/report/:id/photos/:nth/file", file(reportedPhoto));
desk.get("/photo/:id/file", file(askedPhoto));

desk.get("/photo/:id", async (c) => {
	const row = await findPhoto(c);
	if (!row) {
		return c.notFound();
	}
	const query = queryOf(c.env.DB);
	const [[log = []], can] = await Promise.all([
		query([
			{
				sql: "SELECT action, about, done_at, via FROM safety_log WHERE about = ?1 ORDER BY id DESC",
				params: [c.req.param("id")],
			},
		]),
		possible(query, targetsAt(row)),
	]);
	return c.html(hiddenPhotoPage(c.get("nonce"), row, can, log));
});
/** What can be done about a photo and its author. Nobody can say that one is fine without looking at it. */
const targetsAt = ({ id, person_id, is_unseen }: Row) => [
	...targetsOf(
		is_unseen ? forPhotos.filter((name) => name !== "show-photo") : forPhotos,
		String(id),
	),
	...targetsOf(forPeople, String(person_id)),
];

const longestName = 100;
/** A name comes in the form, never in the address: Cloudflare keeps addresses, and a name says who. */
async function showPeople(
	c: Context<Private>,
	asked: { name?: unknown; show?: string; page?: string },
) {
	const name = typeof asked.name === "string" ? asked.name.trim().slice(0, longestName) : "";
	const which = whichPeople.find((one) => one === asked.show) ?? "everyone";
	const query = queryOf(c.env.DB);
	const [[counts = {}] = []] = await query([{ sql: countPeople, params: [name] }]);
	const { page, last, first } = pageOf(asked.page, Number(counts[which]));
	const [people = []] = await query([{ sql: peopleNamed(which), params: [name, String(first)] }]);
	return c.html(peoplePage(c.get("nonce"), people, { name, which, page, last, counts }));
}
desk.get("/people", async (c) =>
	showPeople(c, { show: c.req.query("show"), page: c.req.query("page") }),
);
desk.post("/people", isFromHere, bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
	const { name, go } = await c.req.parseBody();
	const [show, page] = typeof go === "string" ? go.split(" ") : [];
	return showPeople(c, { name, show, page });
});

desk.get("/person/:id", async (c) => {
	const id = c.req.param("id");
	const query = queryOf(c.env.DB);
	const [[row] = [], reports = []] = await query([
		{ sql: personWith, params: [id] },
		{ sql: reportsAbout, params: [id] },
	]);
	return row
		? c.html(
				personPage(c.get("nonce"), row, reports, await possible(query, targetsOf(forPeople, id))),
			)
		: c.notFound();
});

const forSettings = ["check-photos", "voice", "order", "surprises"];
const everyones = "person_id IS NULL AND period";
desk.get("/health", async (c) => {
	const { env } = c;
	const today = new Date().toISOString().slice(0, 10);
	const month = today.slice(0, 7);
	const features = [
		{ name: "Voice", feature: byVoice },
		{ name: "What should I order?", feature: whatToOrder },
	];
	const [
		[[totals = {}] = [], [runs = {}] = [], versions = [], [photos] = [], ...uses],
		usage,
		onGitHub,
		surprisesOn,
		...on
	] = await Promise.all([
		queryOf(env.DB)([
			{
				sql: `SELECT (SELECT count(*) FROM people) AS people,
					(SELECT count(*) FROM people WHERE created_at > unixepoch('now', '-7 days')) AS fresh,
					(SELECT count(*) FROM lists WHERE audience = 'public') AS lists,
					EXISTS (SELECT 1 FROM photo_checking) AS checks`,
			},
			{ sql: howItRuns },
			{ sql: versionsInUse },
			{ sql: "SELECT asked FROM photo_check_counts WHERE month = ?1", params: [month] },
			...features.map(({ feature: { tables } }) => ({
				sql: `SELECT (SELECT used FROM ${tables.counts} WHERE ${everyones} = ?1) AS today,
					(SELECT used FROM ${tables.counts} WHERE ${everyones} = ?2) AS spent`,
				params: [today, month],
			})),
		]),
		usageToday(env),
		lastRunsOnGitHub(),
		hasSurprises(env),
		...features.map(async ({ feature }) => isOn(feature, env)),
	]);
	return c.html(
		healthPage(c.get("nonce"), {
			totals,
			runs,
			versions,
			onGitHub,
			now: Date.now() / 1000,
			usage,
			photos: { used: Number(photos?.asked ?? 0), limit: Number(env.PHOTO_CHECKS_A_MONTH) },
			features: features.map(({ name, feature }, index) => {
				const { inAll, money } = limitsOf(feature, env);
				const used = uses[index]?.[0];
				return {
					name,
					inAll,
					money,
					today: Number(used?.today ?? 0),
					spent: Number(used?.spent ?? 0),
				};
			}),
			switches: [
				{
					command: "check-photos",
					name: "Photo checks",
					isOn: Boolean(totals.checks),
					off: "While off, others see photos that nobody checked, and the privacy page is wrong.",
				},
				...features.map(({ name, feature }, index) => ({
					command: feature.name,
					name,
					isOn: on[index] ?? false,
					off: "While off, the app doesn’t offer it.",
					missing: hasLimits(feature, env)
						? undefined
						: "It has no limits yet, so it can’t be turned on here.",
				})),
				{
					command: "surprises",
					name: "Surprise dinner",
					isOn: surprisesOn,
					off: "While off, nobody can plan one, and links don’t work.",
					missing: areSurprisesSet(env)
						? undefined
						: "It’s off in the settings, so it can’t be turned on here.",
				},
			],
		}),
	);
});
/** How far back was asked for, and the numbers. */
async function metricsOf(c: Context<Private>) {
	const span = spans.find(({ weeks }) => String(weeks) === c.req.query("weeks")) ?? spans[0];
	const answers = await queryOf(c.env.DB)(askTotals(firstDay(Date.now())));
	return { weeks: span.weeks, metrics: metricsFrom(answers, span) };
}
desk.get("/metrics", async (c) => {
	const { weeks, metrics } = await metricsOf(c);
	return c.html(metricsPage(c.get("nonce"), metrics, weeks));
});
desk.get("/metrics/:what", async (c) => {
	const what = c.req.param("what");
	if (!isWeekly(what)) {
		return c.notFound();
	}
	const { weeks, metrics } = await metricsOf(c);
	return c.html(weeklyPage(c.get("nonce"), what, metrics.weekly[what], weeks));
});

const forLists = ["list-name", "list-private"];
/** Which page of `all` was asked for, and what comes before it. */
function pageOf(asked: string | undefined, all: number) {
	const last = Math.max(1, Math.ceil(all / peopleOnAPage));
	const page = Math.min(last, Math.max(1, Math.trunc(Number(asked)) || 1));
	return { page, last, all, first: (page - 1) * peopleOnAPage };
}
/** As with people, a name comes in the form and never in the address. */
async function showLists(c: Context<Private>, asked: { name?: unknown; page?: string }) {
	const name = typeof asked.name === "string" ? asked.name.trim().slice(0, longestName) : "";
	const query = queryOf(c.env.DB);
	const [[found] = []] = await query([{ sql: countLists, params: [stranger, name] }]);
	const where = pageOf(asked.page, Number(found?.lists ?? 0));
	const [lists = []] = await query([
		{ sql: listsNamed, params: [stranger, name, String(where.first)] },
	]);
	return c.html(listsPage(c.get("nonce"), lists, { name, ...where }));
}
desk.get("/lists", async (c) => showLists(c, { page: c.req.query("page") }));
desk.post("/lists", isFromHere, bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
	const { name, go } = await c.req.parseBody();
	return showLists(c, { name, page: typeof go === "string" ? go : undefined });
});

const inMonth = new Intl.DateTimeFormat("en-GB", {
	month: "long",
	year: "numeric",
	timeZone: "UTC",
});
/** What anyone sees of a visit. Phones wrote it, so nothing in it is sure to be there. */
function seenIn({ person_id, id, who, body, photos }: Row): Seen {
	const { place, visitedOn, score, dishes, note } = forOutsiders(String(body));
	const day = Date.parse(visitedOn ?? "");
	return {
		personId: String(person_id),
		id: String(id),
		who: who === null ? null : String(who),
		place: typeof place.name === "string" ? place.name : "No name",
		month: Number.isNaN(day) ? "" : inMonth.format(day),
		score: typeof score === "number" ? score : undefined,
		dishes: Array.isArray(dishes) ? dishes.filter((dish) => typeof dish === "string") : [],
		note: typeof note === "string" ? note : undefined,
		photos: namesIn(photos),
	};
}
/** The names of photos, from our own query. */
function namesIn(photos: Row[string] | undefined): Array<string> {
	const names: unknown = JSON.parse(String(photos ?? "[]"));
	return Array.isArray(names) ? names.filter((name) => typeof name === "string") : [];
}
desk.get("/list/:id", async (c) => {
	const id = c.req.param("id");
	const query = queryOf(c.env.DB);
	const [[list] = [], reports = []] = await query([
		{ sql: listWith, params: [stranger, id] },
		{ sql: openReportsOn, params: [id] },
	]);
	if (!list) {
		return c.notFound();
	}
	const where = pageOf(c.req.query("page"), Number(list.visits));
	const [[rows = []], can] = await Promise.all([
		query([{ sql: visitsIn, params: [stranger, id, String(where.first)] }]),
		possible(query, targetsOf(forLists, id)),
	]);
	return c.html(
		listPage(c.get("nonce"), list, { ...where, visits: rows.map(seenIn), can, reports }),
	);
});

/** A photo in a public list, if a stranger sees it at this moment. */
async function listedPhoto(c: Context<Private>) {
	const { id = "", person = "", visit = "", nth = "" } = c.req.param();
	const [[found] = []] = await queryOf(c.env.DB)([
		{ sql: photosIn, params: [stranger, id, person, visit] },
	]);
	const photo = /^\d$/.test(nth) ? namesIn(found?.photos)[Number(nth)] : undefined;
	return photo === undefined ? undefined : { personId: person, visitId: visit, photo };
}
const listedAt = "/list/:id/photo/:person/:visit/:nth";
desk.get(listedAt, async (c) =>
	(await listedPhoto(c))
		? c.html(photoPage(c.get("nonce"), `/list/${c.req.param("id")}`, `${c.req.path}/file`))
		: c.notFound(),
);
desk.get(`${listedAt}/file`, async (c) => {
	// The same rule as for every other photo here.
	const found = c.req.header("Sec-Fetch-Site") === "same-origin" ? await listedPhoto(c) : undefined;
	const file = found && (await openPhoto(c.env, stranger, found));
	return file ? c.body(file.body, 200, { "Content-Type": "image/jpeg" }) : c.notFound();
});

desk.get("/banned", async (c) => {
	const [found = []] = await queryOf(c.env.DB)([{ sql: bannedSignIns }]);
	return c.html(bannedPage(c.get("nonce"), found));
});
desk.get("/services", (c) => c.html(servicesPage(c.get("nonce"))));

/** What the address asks for, if this page offers it for that report, photo, person or setting. */
async function targetOf(c: Context<Private>) {
	const id = c.req.param("id") ?? "";
	const action = c.req.param("action") ?? "";
	if (c.req.path.startsWith("/photo/")) {
		const row = await findPhoto(c);
		return row && targetsAt(row).find(({ name }) => name === action);
	}
	if (c.req.path.startsWith("/banned/")) {
		return targetsOf(["let-back"], id).find(({ name }) => name === action);
	}
	if (c.req.path.startsWith("/list/")) {
		return targetsOf(forLists, id).find(({ name }) => name === action);
	}
	if (c.req.path.startsWith("/switch/")) {
		return targetsOf(forSettings, id).find(({ name }) => name === action);
	}
	if (c.req.path.startsWith("/person/")) {
		return targetsOf(forPeople, id).find(({ name }) => name === action);
	}
	return (await findReport(queryOf(c.env.DB), id)).targets.find(({ name }) => name === action);
}

/** Asks before doing it, in the words that the command would use. */
async function confirm(c: Context<Private>, { name, command, id }: Target, problem?: string) {
	const back = backFrom(c.req.path);
	const [[found] = []] = await queryOf(c.env.DB)([{ sql: command.look, params: [id] }]);
	const answer = found ? command.says(found) : { cannot: "That is gone." };
	if ("cannot" in answer) {
		return c.html(messagePage(c.get("nonce"), "Nothing was changed", answer.cannot, back), 409);
	}
	const sealed = await seal(c.get("note"), whatIsAsked(name, id, found));
	return c.html(
		confirmPage(c.get("nonce"), {
			name,
			back,
			will: answer.will,
			seal: sealed,
			problem,
			wants: command.more?.wants,
			why: command.why,
			isBanned: Boolean(found?.for_good),
			turn: command.about === "setting" ? id : undefined,
		}),
		problem ? 409 : 200,
	);
}
/** All that the question was made from. If any of it changes, the yes no longer counts. */
const whatIsAsked = (name: string, id: string, found: Row | undefined) =>
	JSON.stringify([name, id, found]);

/** Where someone goes back to from `/…/do/…`. A switch and a banned sign-in have no page of their own. */
const backFrom = (path: string) =>
	path.startsWith("/switch/")
		? "/health"
		: path.startsWith("/banned/")
			? "/banned"
			: path.replace(/\/do\/[^/]+$/, "");

/** The answer to `why`, for `stepsOf`, or nothing if it isn't one of those we offer. */
function whyFrom({ reason, days = "", note = "" }: Record<string, string | File>, canEnd: boolean) {
	if (!isReason(reason) || typeof days !== "string" || !Object.hasOwn(lengths, days)) {
		return undefined;
	}
	const words = typeof note === "string" ? note.trim().slice(0, longestNote) : "";
	return JSON.stringify({ reason, days: canEnd ? days : "", note: words });
}

for (const what of ["report", "photo", "person", "switch", "banned", "list"]) {
	const path = `/${what}/:id/do/:action`;
	// Signing in again halfway comes back here without the yes, and so asks once more.
	desk.get(path, async (c) => {
		const target = await targetOf(c);
		return target ? confirm(c, target) : c.notFound();
	});
	// Room for a note of 500 letters, each of which a browser can send as twelve.
	desk.post(path, isFromHere, bodyLimit({ maxSize: 16 * 1024 }), async (c) => {
		const target = await targetOf(c);
		if (!target) {
			return c.notFound();
		}
		const { name, command, id } = target;
		const form = await c.req.parseBody();
		const { seal: given, more } = form;
		const query = queryOf(c.env.DB);
		const [[found] = []] = await query([{ sql: command.look, params: [id] }]);
		if (!(await isSealed(c.get("note"), whatIsAsked(name, id, found), given))) {
			return confirm(c, target, "Something changed since you opened this. Read it again.");
		}
		if (!found || "cannot" in command.says(found)) {
			return confirm(c, target);
		}
		const extra = command.why
			? whyFrom(form, command.why.canEnd)
			: typeof more === "string"
				? more.trim()
				: "";
		if (extra === undefined) {
			return confirm(c, target, "Choose why.");
		}
		if (command.more && !command.more.isGood.test(extra)) {
			return confirm(c, target, `Add ${command.more.wants}, without spaces.`);
		}
		const back = backFrom(c.req.path);
		const steps = stepsOf(name, command, {
			id,
			more: extra,
			via: "page",
			// The log never says whose it was, so nothing about a person, a sign-in or a list alone.
			doneOn: /^\/(person|banned|list)\//.test(c.req.path) ? undefined : c.req.param("id"),
		});
		if (!hasWorked(command, await query(steps))) {
			return c.html(messagePage(c.get("nonce"), "Nothing was changed", didNotWork, back), 409);
		}
		c.executionCtx.waitUntil(
			copyAndClear(c.env, name, found, c.req.param("id") ?? "").catch((error: unknown) =>
				console.error(error),
			),
		);
		// To the page itself, so that going back or reloading never does it twice.
		// One that isn't public any more has no page here.
		const to = forPhotos.includes(name) ? "/" : name === "list-private" ? "/lists" : back;
		return c.redirect(to, 303);
	});
}

/** Another site could send the owner's browser here. */
async function isFromHere(c: Context<Private>, next: () => Promise<void>) {
	const from = c.req.header("Sec-Fetch-Site");
	const isOurs =
		c.req.header("Origin") === `https://${c.get("settings").address}` &&
		(from === undefined || from === "same-origin");
	if (!isOurs) {
		return c.html(
			messagePage(c.get("nonce"), "Nothing was changed", "Use the button on the page itself."),
			403,
		);
	}
	const { success } = await c.env.CHANGE_LIMIT.limit({ key: "reports page" });
	return success
		? next()
		: c.html(
				messagePage(c.get("nonce"), "Too many at once", "Wait a minute, then try again."),
				429,
			);
}

/** The files, at once. If this fails, the job that runs three times a day does it. */
async function copyAndClear(env: Cloudflare.Env, name: string, found: Row, reportId: string) {
	if (name === "hold" || name === "sent") {
		await saveHeldOf(env, reportId);
	}
	if (name === "remove-photo") {
		await saveHeld(env, String(found.person_id));
		await deleteRemoved(env);
	}
}
