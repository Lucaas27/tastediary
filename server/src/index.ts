import { forgetRuns, tellOfUsage, wentWell } from "./what-runs.ts";
import { Hono } from "hono";
import { forgetUses } from "./ai-limits.ts";
import { appLinks } from "./app-links.ts";
import { accounts, forgetDeleted } from "./accounts.ts";
import { bestDishes } from "./best-dishes.ts";
import { contact } from "./contact.ts";
import { diary } from "./diary.ts";
import { clearHeld, deleteRemoved, saveHeld } from "./held.ts";
import { botPage } from "./bot-page.ts";
import { helpPage } from "./help-page.ts";
import { joinPage } from "./join-page.ts";
import { listEntries } from "./list-entries.ts";
import { listInterests } from "./list-interests.ts";
import { listTalk } from "./list-talk.ts";
import { lists } from "./lists.ts";
import { logProblem } from "./log.ts";
import { meals } from "./meals.ts";
import { noteTotals } from "./metrics.ts";
import { forgetCounts, notices } from "./notices.ts";
import { notTooManyPages } from "./not-too-often.ts";
import { isOurOwn, onlyWhatMayBeRecorded } from "./own-address.ts";
import { order } from "./what-to-order.ts";
import { whatToOrder } from "./order-limits.ts";
import { ownerReports } from "./owner-reports.ts";
import { checkOnTime, everyMinute, photoChecks } from "./photo-checks.ts";
import { places } from "./places.ts";
import { planPage } from "./plan-page.ts";
import { forgetPlanLinks, plans } from "./plans.ts";
import { privacyPage } from "./privacy-page.ts";
import { placeLinks } from "./place-links.ts";
import { publicLists } from "./public-lists.ts";
import { clearHandled, remindUs, reports } from "./reports.ts";
import { rulesPage } from "./rules-page.ts";
import { safety } from "./safety.ts";
import { endSuspensions, forgetLog } from "./safety-actions.ts";
import { forgetSharing, sharing } from "./sharing.ts";
import { notTooOld } from "./too-old.ts";
import { isBrowsing, missing, site } from "./site.ts";
import { siteFilm } from "./site-film.ts";
import { surprisePage } from "./surprise-page.ts";
import { forgetSurprises, surprises } from "./surprises.ts";
import { topThree } from "./top-three.ts";
import { voice } from "./voice.ts";
import { byVoice } from "./voice-limits.ts";

const app = new Hono<{ Bindings: Cloudflare.Env }>();

// Browsers then never open these without encryption, whatever the link says. On our own address that
// is everything. On workers.dev it is the web pages.
const webPages = new Set([
	"/",
	"/where-should-i-eat",
	"/surprise-dinner",
	"/join",
	"/together",
	"/surprise",
	"/plan",
	"/privacy",
	"/terms",
	"/rules",
	"/help",
	"/bot",
]);
app.use(async (c, next) => {
	await next();
	if (isOurOwn(c) || webPages.has(c.req.path)) {
		c.header("Strict-Transport-Security", "max-age=31536000");
	}
});

// The owner's page has an address of its own, and nothing else answers there. Everywhere else, this
// does nothing.
app.use(ownerReports);
// Before the rest, so that nothing else ever answers what our own address may not be asked.
app.use(onlyWhatMayBeRecorded);
app.use(notTooOld);

// Answers only when the database and both places for files do too. A deploy asks once, and
// GitHub asks the live server every few minutes. See .github/workflows/live-server.yml.
// Nothing here is remembered from an earlier answer, so "ok" is always about now. The limit comes
// first, so that a flood from one address costs the database nothing.
app.get("/health", notTooManyPages, async (c) => {
	const [, places] = await Promise.all([
		c.env.DB.prepare("SELECT 1").first(),
		c.env.PLACES.head("current.json"),
		// There is no such photo. Being told so is enough to know that the bucket answers.
		c.env.PHOTOS.head("health"),
	]);
	if (!places) {
		throw new Error("The places bucket has no current version");
	}
	return c.json({ ok: true, version: c.env.VERSION.id }, 200, { "Cache-Control": "no-store" });
});

app.route("/places", places);
app.route("/diary", diary);
app.route("/", joinPage);
app.route("/", surprisePage);
app.route("/", planPage);
app.route("/", appLinks);
app.use("/privacy", notTooManyPages);
app.route("/", privacyPage);
app.use("/terms", notTooManyPages);
app.use("/rules", notTooManyPages);
app.route("/", rulesPage);
app.use("/help", notTooManyPages);
app.route("/", helpPage);
app.use("/bot", notTooManyPages);
app.route("/", botPage);
app.route("/", site);
app.route("/", siteFilm);
app.route("/", accounts);
app.route("/", lists);
app.route("/", listEntries);
app.route("/", listInterests);
app.route("/", listTalk);
app.route("/", publicLists);
app.route("/", placeLinks);
app.route("/", sharing);
app.route("/", meals);
app.route("/", topThree);
app.route("/", bestDishes);
app.route("/", safety);
app.route("/", reports);
app.route("/", photoChecks);
app.route("/", contact);
app.route("/", notices);
app.route("/", voice);
app.route("/", order);
app.route("/", surprises);
app.route("/", plans);

app.notFound((c) => (isBrowsing(c) ? missing(c) : c.json({ error: "not_found" }, 404)));

// The details go to our logs. The phone gets a plain answer with nothing private in it.
app.onError((error, c) => {
	logProblem(c, error);
	return c.json({ error: "server_error" }, 500);
});

// `triggers` in cloudflare.config.ts says when.
const scheduled: ExportedHandlerScheduledHandler<Cloudflare.Env> = async (controller, env) => {
	if (controller.cron === everyMinute) {
		// One that fails mustn't stop the other.
		const [ended, checked] = await Promise.allSettled([
			endSuspensions(env.DB).run(),
			checkOnTime(env, controller.scheduledTime),
		]);
		for (const result of [ended, checked]) {
			if (result.status === "rejected") {
				throw result.reason;
			}
		}
		const minute = new Date(controller.scheduledTime).getUTCMinutes();
		if (minute % 10 === 0) {
			await wentWell(env.DB, "minute");
		}
		if (minute % 30 === 0) {
			await tellOfUsage(env);
		}
		return;
	}
	const problems: Array<unknown> = [];
	for (const job of [
		// First, because the privacy policy says within a day.
		() => forgetSurprises(env.DB),
		() => forgetPlanLinks(env.DB),
		remindUs,
		// Early, because the privacy policy says how long that stays at most.
		clearHeld,
		// `clearHandled` leaves alone what this couldn't copy.
		saveHeld,
		clearHandled,
		deleteRemoved,
		() => noteTotals(env.DB).run(),
		() =>
			env.DB.batch([
				forgetDeleted(env.DB),
				forgetCounts(env.DB),
				forgetLog(env.DB),
				...forgetRuns(env.DB),
				...forgetSharing(env.DB),
				...forgetUses(byVoice, env.DB),
				...forgetUses(whatToOrder, env.DB),
			]),
	]) {
		// One that fails mustn't stop the others, today and every day after.
		try {
			await job(env);
		} catch (error) {
			problems.push(error);
		}
	}
	if (problems.length > 0) {
		throw new AggregateError(problems, "Part of the check failed");
	}
	await wentWell(env.DB, "daily");
};

export default Object.assign(app, { scheduled });
