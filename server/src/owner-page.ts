import { written } from "./account-code.ts";
import { html, raw } from "hono/html";
import { inDanger, peopleOnAPage, subjectOf, tidy, whichPeople } from "./safety-lists.ts";
import type { Row, WhichPeople } from "./safety-lists.ts";
import { look } from "./web-page.ts";

// What the owner's page for reports looks like. `html` escapes everything put into it, and nothing here
// may use `raw` for what someone wrote. The page has no scripts at all.

type Html = ReturnType<typeof html>;

const style = `${look}
:root { --line: #38405a; --danger: #ffb4ab; --danger-back: #43232a; --button: #2c3550; --warn: #f3cf8a; --warn-back: #3d3320; }
@media (prefers-color-scheme: light) {
	:root { --line: #d3d9e6; --danger: #a3182a; --danger-back: #fdecee; --button: #ffffff; --warn: #7a4d00; --warn-back: #fbeccb; }
}
main { padding: 24px 16px 64px; }
h1 { margin-bottom: 14px; overflow-wrap: anywhere; }
h2 { margin-top: 28px; }
nav { margin-bottom: 12px; }
nav a, .cards a { display: flex; min-height: 44px; }
nav a { align-items: center; width: fit-content; }
.muted { color: var(--muted); }
.card, .cards li { margin: 0 0 12px; padding: 14px 16px; border-radius: 14px; background: var(--card); }
.cards { padding: 0; list-style: none; }
.cards li { padding: 0; }
.cards a { flex-direction: column; justify-content: center; padding: 12px 16px; border-radius: 14px; color: inherit; text-decoration: none; }
.cards small { color: var(--muted); font-size: .88em; }
.urgent { border: 2px solid var(--danger); background: var(--danger-back) !important; }
.urgent b { color: var(--danger); }
dl { margin: 0; }
dt { color: var(--muted); font-size: .88em; }
dd { margin: 0 0 10px; }
dd:last-child { margin-bottom: 0; }
blockquote { margin: 0; padding-left: 12px; border-left: 3px solid var(--line); overflow-wrap: anywhere; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 12px; }
.button { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 10px 18px; border: 1px solid var(--line); border-radius: 12px; background: var(--button); color: var(--ink); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
.button.strong { border-color: var(--danger); color: var(--danger); }
.button:focus-visible, input:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.steps { padding-left: 24px; }
.steps li { margin-bottom: 16px; }
.steps .button { margin-top: 8px; }
label { display: block; margin-bottom: 14px; font-weight: 600; }
input { display: block; width: 100%; min-height: 48px; margin-top: 6px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--background); color: var(--ink); font: inherit; }
img { display: block; max-width: 100%; height: auto; border-radius: 12px; }
fieldset { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0 0 18px; padding: 0; border: 0; }
legend { padding: 0 0 6px; font-weight: 600; }
.choice { display: flex; align-items: center; gap: 10px; min-height: 48px; margin: 0; padding: 8px 12px; border: 1px solid var(--line); border-radius: 12px; font-size: .92em; font-weight: 400; line-height: 1.3; cursor: pointer; }
.choice:has(:checked) { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); font-weight: 600; }
.choice:has(:focus-visible) { outline: 3px solid var(--accent); outline-offset: 3px; }
.choice input { flex: none; width: 20px; min-height: 20px; height: 20px; margin: 0; padding: 0; accent-color: var(--accent); }
textarea { display: block; width: 100%; margin: 6px 0; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--background); color: var(--ink); font: inherit; font-weight: 400; }
textarea:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
label small { color: var(--muted); font-weight: 400; }
.sections { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; margin-bottom: 20px; padding: 4px; border-radius: 12px; background: var(--card); }
nav.sections a { justify-content: center; padding: 0 2px; width: auto; border-radius: 9px; color: var(--muted); font-size: .88em; font-weight: 600; text-decoration: none; }
nav.sections a[aria-current] { background: var(--ink); color: var(--background); }
.totals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.totals div { padding: 12px 14px; border-radius: 14px; background: var(--card); }
.totals dd { margin: 0; font-size: 1.55em; font-weight: 600; }
.usage { padding: 11px 14px; }
.usage p { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; margin: 0; font-size: .92em; }
.usage span { color: var(--muted); }
progress { display: block; width: 100%; height: 7px; margin: 7px 0 3px; appearance: none; border: 0; border-radius: 4px; overflow: hidden; background: var(--line); }
progress::-webkit-progress-bar { background: var(--line); }
progress::-webkit-progress-value { border-radius: 4px; background: var(--accent); }
progress::-moz-progress-bar { border-radius: 4px; background: var(--accent); }
progress.near::-webkit-progress-value { background: var(--warn); }
progress.near::-moz-progress-bar { background: var(--warn); }
.search { position: relative; margin-bottom: 14px; }
.search input { margin: 0; padding-right: 92px; }
.search .button { position: absolute; right: 5px; bottom: 5px; min-height: 38px; padding: 4px 16px; border: 0; border-radius: 8px; background: var(--accent); color: var(--background); }
.tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(5.4em, 100%), 1fr)); gap: 6px; margin: 14px 0; }
.tab { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 52px; padding: 5px 4px; border: 1px solid var(--line); border-radius: 12px; background: none; color: var(--ink); font: inherit; font-size: .85em; font-weight: 600; line-height: 1.35; text-decoration: none; cursor: pointer; }
nav .tab { width: auto; min-height: 44px; }
.tab span { color: var(--muted); font-weight: 400; }
.tab[aria-current] { border-color: var(--ink); background: var(--ink); color: var(--background); }
.tab[aria-current] span { color: inherit; }
.tab:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.rows { margin: 0 0 14px; padding: 0; overflow: hidden; border-radius: 14px; background: var(--card); list-style: none; }
.rows li { margin: 0; border-top: 1px solid var(--line); }
.rows li:first-child { border-top: 0; }
.rows li > a, .rows .act { display: flex; align-items: center; gap: 12px; min-height: 62px; padding: 10px 14px; color: inherit; text-decoration: none; }
.rows li > a:focus-visible { outline-offset: -3px; }
.rows li > a::after { content: "\\203A" / ""; color: var(--muted); font-size: 1.3em; }
.rows .who { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.rows b { font-weight: 600; }
.rows small { display: block; color: var(--muted); font-size: .85em; }
.end { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
.chip { padding: 2px 9px; border-radius: 11px; background: var(--warn-back); color: var(--warn); font-size: .78em; font-weight: 600; white-space: nowrap; }
.chip.banned { background: var(--danger-back); color: var(--danger); }
.initial { display: grid; flex: none; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: var(--line); font-weight: 600; }
.pages { display: flex; align-items: center; justify-content: space-between; gap: 10px; color: var(--muted); }
.pages > :first-child:not(.button) { min-width: 1px; }
.person { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
.person h1 { margin: 0 0 4px; }
.person .initial { width: 60px; height: 60px; font-size: 1.5em; }
.facts { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.facts dd { margin: 0; }
.chart { --now: #7f8cf0; --then: #4a5480; }
.rows { --now: #7f8cf0; --then: #4a5480; }
@media (prefers-color-scheme: light) { .chart, .rows { --now: #3b4cc0; --then: #b4bddf; } }
.chart svg { display: block; width: 100%; height: auto; margin-top: 10px; }
.chart text { fill: var(--muted); font-size: 12px; }
.chart .value { fill: var(--ink); font-size: 15px; font-weight: 600; }
.now { fill: var(--now); }
.then { fill: var(--then); }
.all { fill: var(--then); opacity: .55; }
.floor { stroke: var(--line); }
.chart .muted { margin: 0; font-size: .92em; }
h2.big { margin: 0 0 4px; font-size: 1.1em; font-weight: 400; }
.big strong { display: block; font-size: 1.7em; font-weight: 600; line-height: 1.25; }
.key { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 10px 0 0; color: var(--muted); font-size: .85em; }
.key i { display: inline-block; width: 11px; height: 11px; margin-right: 6px; border-radius: 3px; background: var(--now); }
.key .all { background: var(--then); }
summary { min-height: 44px; padding-top: 12px; color: var(--muted); font-size: .88em; cursor: pointer; }
summary:focus-visible { outline: 3px solid var(--accent); }
table { font-size: .92em; font-variant-numeric: tabular-nums; }
th { font-weight: 400; text-align: left; }
th, td { padding: 3px 20px 3px 0; }
.spark { flex: none; width: 80px; height: 30px; }
.figure { flex: none; width: 76px; text-align: right; }
.figure strong { font-weight: 600; font-size: 1.1em; }
pre { margin: 0; font: .88em/1.5 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }`;

const home = { to: "/", name: "All reports" };
/** The parts of this site, for the top of each. */
const tabs = {
	"/": "Reports",
	"/people": "People",
	"/lists": "Lists",
	"/health": "Health",
	"/metrics": "Metrics",
};
type Around = {
	/** Which of those this is. */
	tab?: keyof typeof tabs;
	/** Where the link at the top goes, if anywhere. */
	back?: { to: string; name: string };
	/** In place of the title as the heading. */
	heading?: Html;
};
export const shell = (
	nonce: string,
	title: string,
	inside: Html,
	{ tab, back, heading }: Around = { back: home },
) =>
	html`<!DOCTYPE html>
		<html lang="en-GB">
			<head>
				<meta charset="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<meta name="robots" content="noindex" />
				<meta name="color-scheme" content="dark light" />
				<title>${title}</title>
				<link rel="icon" href="data:," />
				<style nonce="${nonce}">${raw(style)}</style>
			</head>
			<body>
				<main>
					${
						tab
							? html`<nav class="sections">
									${Object.entries(tabs).map(
										([to, name]) =>
											html`<a href="${to}" ${to === tab ? raw(' aria-current="page"') : ""}
												>${name}</a
											>`,
									)}
								</nav>`
							: ""
					}
					${back ? html`<nav><a href="${back.to}">${back.name}</a></nav>` : ""}
					${heading ?? html`<h1>${title}</h1>`} ${inside}
				</main>
			</body>
		</html>`;

const inUk = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	timeZone: "Europe/London",
});
const when = (seconds: Row[string] | undefined) => inUk.format(Number(seconds) * 1000);
const aDay = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
const day = (date: Row[string] | undefined) => aDay.format(new Date(`${date}T00:00:00Z`));

/** Someone else wrote it. Letters that run from right to left stay inside, too. */
export const theirs = (words: Row[string] | undefined) => html`<bdi>${tidy(words ?? null)}</bdi>`;

/** The same words as in the app. See `reasons` in `app/src/safety.ts`. */
const reasons: Record<string, string> = {
	[inDanger]: "A child may be in danger",
	unkind: "Unkind or bullying",
	sexual_or_violent: "Sexual or violent",
	spam: "Spam or made up",
	other: "Something else",
};
const reasonOf = ({ reason }: Row) => reasons[String(reason)] ?? tidy(reason ?? null);

/** Each button, what the log calls it, and whether it is one to think about twice. */
const labels: Record<string, { button: string; done: string; isStrong?: boolean }> = {
	"delete-comment": { button: "Delete comment", done: "Comment deleted", isStrong: true },
	"take-out": { button: "Take out of lists", done: "Taken out of lists", isStrong: true },
	"rename-list": { button: "Rename list", done: "List renamed" },
	"make-private": { button: "Make list private", done: "List made private" },
	"remove-photo": {
		button: "Remove profile photo",
		done: "Profile photo removed",
		isStrong: true,
	},
	close: { button: "Close", done: "Closed" },
	hold: { button: "Hold", done: "Held" },
	sent: { button: "Sent", done: "Marked as sent" },
	release: { button: "Release", done: "Released", isStrong: true },
	suspend: { button: "Suspend", done: "Suspended", isStrong: true },
	ban: { button: "Ban", done: "Banned", isStrong: true },
	lift: { button: "Unsuspend", done: "Suspension or ban lifted" },
	"show-photo": { button: "Show", done: "Hidden photo shown" },
	"keep-hidden": { button: "Keep hidden", done: "Photo kept hidden" },
	"hide-photo": { button: "Hide again", done: "Photo hidden again" },
	"list-name": { button: "Rename to “List”", done: "Public list renamed" },
	"list-private": { button: "Make private", done: "Public list made private" },
	"let-back": { button: "Unban", done: "Deleted account unbanned" },
	"check-photos": { button: "photo checks", done: "Photo checks" },
	voice: { button: "voice", done: "Voice" },
	order: { button: "What should I order?", done: "What should I order?" },
	surprises: { button: "surprise dinner", done: "Surprise dinner" },
};
/** `isBanned` is about the person now: undoing a ban and undoing a suspension have names of their own. */
export const labelOf = (name: string, isBanned = false) =>
	name === "lift" && isBanned ? "Unban" : (labels[name]?.button ?? name);

export const button = (path: string, name: string, isBanned = false) =>
	html`<a class="${labels[name]?.isStrong ? "button strong" : "button"}" href="${path}/do/${name}"
		>${labelOf(name, isBanned)}</a
	>`;
const buttons = (path: string, names: Array<string>, isBanned = false) =>
	names.length > 0
		? html`<div class="actions">${names.map((name) => button(path, name, isBanned))}</div>`
		: "";

export const countOf = (many: number, one: string, more: string) =>
	`${many} ${many === 1 ? one : more}`;

const stoppedAs = (stopped: Row[string] | undefined) =>
	stopped === ", banned" ? "Banned" : stopped === ", suspended" ? "Suspended" : "No";

const howItIsHeld = ({ is_held, held_until }: Row) =>
	is_held
		? "Yes, by hand"
		: held_until
			? `By itself, until ${day(held_until)}`
			: "No, it isn’t held";

export type Home = {
	waiting: Array<Row>;
	withoutAccount: Array<Row>;
	photos: Array<Row>;
	holds: Array<Row>;
	stopped: Array<Row>;
	log: Array<Row>;
};

/** Enough for one page. The oldest come first, so the rest appear as these are closed. */
const mostShown = 100;

export function homePage(
	nonce: string,
	{ waiting, withoutAccount, photos, holds, stopped, log }: Home,
) {
	const count = waiting.length + withoutAccount.length;
	return shell(
		nonce,
		"Reports",
		html`<p class="muted">${count === 0 ? "Nothing is waiting." : `${count} waiting`}</p>
			<ul class="cards">
				${withoutAccount.map(
					({ id, goes }) =>
						html`<li class="urgent">
							<a href="/report/${id}"
								><b>URGENT: a child may be in danger</b><span>The account is gone</span
								><small>Held by itself, until ${day(goes)}</small></a
							>
						</li>`,
				)}${waiting.slice(0, mostShown).map((row) => {
					const isUrgent = row.reason === inDanger;
					return html`<li class="${isUrgent ? "urgent" : ""}">
						<a href="/report/${row.id}"
							><b>${isUrgent ? "URGENT: a child may be in danger" : reasonOf(row)}</b
							><span>${subjectOf(row).what}, from ${theirs(row.name)}</span
							><small
								>${when(row.created_at)}. ${countOf(Number(row.about_them), "report", "reports")}
								about this
								person${row.stopped ? `. ${stoppedAs(row.stopped)}` : ""}${isUrgent ? `. ${row.is_held ? "Held by hand" : row.held_until ? `Held by itself, until ${day(row.held_until)}` : "It isn’t held"}` : ""}</small
							></a
						>
					</li>`;
				})}
			</ul>
			${waiting.length > mostShown ? html`<p class="muted">These are the first ${mostShown}. The rest appear as you close them.</p>` : ""}
			${
				photos.length > 0
					? html`<h2>Hidden photos to look at again</h2>
							<ul class="cards">
								${photos.map(
									({ id, name, asked_at }) =>
										html`<li>
											<a href="/photo/${id}"
												><b>A photo of ${theirs(name)}’s</b
												><small>Asked on ${when(asked_at)}</small></a
											>
										</li>`,
								)}
							</ul>`
					: ""
			}
			${
				holds.length > 0
					? html`<h2>Held</h2>
							<ul class="cards">
								${holds.map(
									({ id, name, person_id, goes, sent, ends, is_short, is_over }) =>
										html`<li>
											<a href="/report/${id}"
												><b
													>${person_id === null ? "Only the reference is left" : html`About ${theirs(name)}`}</b
												><small
													>${
														sent !== null
															? `Sent on ${day(sent)}. ${person_id === null ? `The reference goes on ${day(ends)}` : `Held until ${day(goes)}`}`
															: is_over
																? "Released. It is deleted within a day"
																: `${is_short ? "By itself" : "By hand"}, until ${day(goes)}. Not sent`
													}</small
												></a
											>
										</li>`,
								)}
							</ul>`
					: ""
			}
			${
				stopped.length > 0
					? html`<h2>Suspended or banned</h2>
							<ul class="cards">
								${stopped.map(
									({ id, name, for_good, since }) =>
										html`<li>
											<a href="/person/${id}"
												><b>${theirs(name)}</b
												><small>${for_good ? "Banned" : "Suspended"} on ${when(since)}</small></a
											>
										</li>`,
								)}
							</ul>`
					: ""
			}
			${
				log.length > 0
					? html`<h2>Done lately</h2>
							${history(log, true)}`
					: ""
			}`,
		{ tab: "/" },
	);
}

const history = (log: Array<Row>, hasLinks = false) =>
	html`<ul>
		${log.map(({ action, about, done_at, via, is_photo }) => {
			const isSwitch = about === "on" || about === "off";
			const done = `${labels[String(action)]?.done ?? tidy(action ?? null)}${isSwitch ? ` turned ${about}` : ""}`;
			return html`<li>
				${hasLinks && about !== null && !isSwitch ? html`<a href="${is_photo ? "/photo" : "/report"}/${about}">${done}</a>` : done}
				<span class="muted">on ${when(done_at)}${via === "command" ? ", by command" : ""}</span>
			</li>`;
		})}
	</ul>`;

export type Report = {
	id: string;
	/** Nothing once the account is gone, and then only what is held is left. */
	report?: Row;
	held?: Row;
	/** What can be done now, by name. */
	can: Array<string>;
	photos: Array<string>;
	log: Array<Row>;
	/** Someone opened the steps for the sexual abuse of a child, on a report with another reason. */
	isGrave: boolean;
};

export function reportPage(nonce: string, page: Report) {
	const { id, report, held, can, photos, log } = page;
	const path = `/report/${id}`;
	const isUrgent = report ? report.reason === inDanger : true;
	const isGrave = isUrgent || page.isGrave;
	const subject = report && subjectOf(report);
	const only = (...names: Array<string>) => names.filter((name) => can.includes(name));
	const about = only(...(subject?.actions ?? []));
	const them = only("suspend", "ban", "lift");
	const holding = only("hold", "sent", "release");
	return shell(
		nonce,
		subject?.what ?? "A report whose account is gone",
		html`${isGrave ? steps(path, page) : ""}
		${
			report && subject
				? html`<div class="card">
						<dl>
							<dt>Reason</dt>
							<dd>${reasonOf(report)}</dd>
							<dt>Account code</dt>
							<dd><a href="/person/${report.person_id}">${written(report.code)}</a></dd>
							<dt>${subject.isGone ? "What it said" : "What was reported"}</dt>
							<dd>
								${
									subject.isGone
										? "Gone: it wasn’t in the list when the report arrived, or never was"
										: report.words === null
											? "No words that they shared"
											: html`<blockquote>${theirs(report.words)}</blockquote>`
								}
							</dd>
							${
								report.details === null
									? ""
									: html`<dt>Added by whoever reported it</dt>
											<dd><blockquote>${theirs(report.details)}</blockquote></dd>`
							}
							${
								report.place === null
									? ""
									: html`<dt>Place</dt>
											<dd>${theirs(report.place)}</dd>`
							}
							${
								report.dishes === null
									? ""
									: html`<dt>Dishes</dt>
											<dd>${theirs(report.dishes)}</dd>`
							}
							${
								photos.length === 0
									? ""
									: html`<dt>Photos</dt>
											<dd>
												${
													report.is_unseen || isGrave
														? `${photos.length}, kept with the report. Don’t open, copy or send them: a child may be in danger, or something of this person’s is held.`
														: html`<div class="actions">
																${photos.map((_, index) => html`<a class="button" href="${path}/photos/${index}">View photo${photos.length > 1 ? ` ${index + 1}` : ""}</a>`)}
															</div>`
												}
											</dd>`
							}
							${
								report.hidden
									? html`<dt>Hidden photos</dt>
											<dd>
												${countOf(Number(report.hidden), "more photo", "more photos")} of it, which
												others didn’t see. They can’t be opened here. Hold keeps them too.
											</dd>`
									: ""
							}
							<dt>From</dt>
							<dd><a href="/person/${report.person_id}">${theirs(report.name)}</a></dd>
							<dt>Suspended or banned</dt>
							<dd>${stoppedAs(report.stopped)}</dd>
							<dt>Reports about this person</dt>
							<dd>${report.about_them}</dd>
							<dt>Held</dt>
							<dd>${howItIsHeld(report)}</dd>
							<dt>Reported</dt>
							<dd>${when(report.created_at)}</dd>
							<dt>Closed</dt>
							<dd>${report.handled_at === null ? "No" : when(report.handled_at)}</dd>
						</dl>
					</div>`
				: ""
		}
		${
			held
				? html`<h2>Held</h2>
						<div class="card">
							<p>
								${
									held.person_id === null
										? "What was held is gone, and only the reference is left."
										: `Held until ${day(held.goes)}.`
								}${held.sent === null ? "" : html` Sent on ${day(held.sent)}, as ${theirs(held.reference)}.`}
							</p>
							${held.person_id === null ? "" : html`<a class="button" href="${path}/held">See what is held</a>`}
						</div>`
				: ""
		}
		${
			about.length > 0
				? html`<h2>What they shared</h2>
						${buttons(path, about)}`
				: ""
		}
		${
			them.length > 0
				? html`<h2>The person</h2>
						${buttons(path, them, report?.stopped === ", banned")}`
				: ""
		}
		${
			holding.length > 0
				? html`<h2>For the authorities</h2>
						${buttons(path, holding)}`
				: ""
		}
		${
			can.includes("close")
				? html`<h2>Nothing more to do</h2>
						${buttons(path, ["close"])}`
				: ""
		}
		${isGrave ? "" : html`<p><a href="${path}?steps=1">This may be the sexual abuse of a child</a></p>`}
		${
			log.length > 0
				? html`<h2>What you did</h2>
						${history(log)}`
				: ""
		}`,
	);
}

/** The steps of docs/safety.md, in the same order. A change there needs one here. */
function steps(path: string, { report, held, can }: Report) {
	const next = (name: string, done: string) =>
		can.includes(name) ? html`<br />${button(path, name)}` : html`<br /><b>${done}</b>`;
	const isHeld = held !== undefined && !held.is_short;
	return html`<div class="card urgent">
			<p><b>If a child is in danger now, call 999 first.</b></p>
			<p><a class="button strong" href="tel:999">Call 999</a></p>
			<p>
				If this may be the sexual abuse of a child, don’t open, download, copy or send any photo. Do
				these in order:
			</p>
			<ol class="steps">
				<li>
					<b>Hide it.</b> Nobody else sees anything of theirs from then
					on.${report ? next("ban", "Done: they are banned.") : html`<br /><b>The account is gone.</b>`}
				</li>
				<li>
					<b>Hold it.</b> The server keeps the report, the account and the two weeks before, for a
					year.${next("hold", isHeld ? "Done: it is held." : "It can’t be held now.")}
				</li>
				<li>
					<b>Report it to the National Crime Agency.</b> Ask how they want to receive the
					photos.${held && held.person_id !== null ? html`<br /><a class="button" href="${path}/held">See what is held</a>` : ""}
				</li>
				<li>
					<b>Write down the reference,</b> on the same
					day.${
						held && held.sent !== null
							? html`<br /><b>Done: sent on ${day(held.sent)}.</b>`
							: isHeld
								? next("sent", "")
								: html`<br /><span class="muted">Hold it first.</span>`
					}
				</li>
				<li>
					<b>Close the report.</b> What is held by hand
					stays.${
						!report || report.handled_at !== null
							? html`<br /><b>Done: it is closed.</b>`
							: isHeld
								? next("close", "Done: it is closed.")
								: html`<br /><span class="muted">Hold it first.</span>`
					}
				</li>
			</ol>
			<p>Don’t tell the person why, unless the Agency says that you may.</p>
		</div>
		<p class="muted">If it turns out to be something else, use the buttons below.</p>`;
}

export const heldPage = (nonce: string, id: string, things: Array<Row>) =>
	shell(
		nonce,
		"What is held",
		html`<nav><a href="/report/${id}">Back to the report</a></nav>
			<p class="muted">In words only. The photos are named here and never shown.</p>
			${things.map(
				({ what, body }) =>
					html`<h2>${tidy(what ?? null)}</h2>
						<div class="card"><pre>${spread(body)}</pre></div>`,
			)}`,
	);

/** One field to a line. Escaping comes after, like for everything else. */
function spread(body: Row[string] | undefined) {
	const found: unknown = JSON.parse(String(body));
	return JSON.stringify(
		found,
		(_, value: unknown) => (typeof value === "string" ? tidy(value) : value),
		2,
	);
}

/** One photo, after a tap. */
export const photoPage = (nonce: string, back: string, file: string) =>
	shell(
		nonce,
		"Photo",
		html`<nav><a href="${back}">Back</a></nav>
			<p><img src="${file}" alt="The photo" /></p>
			<p>
				If this may be the sexual abuse of a child, stop here. Don’t copy or send
				it.${
					back.startsWith("/report/")
						? html` <a href="${back}?steps=1">See the steps</a>.`
						: back.startsWith("/list/")
							? " Make the list private, and follow “Child sexual abuse” in docs/safety.md."
							: " Leave it hidden, and follow “Child sexual abuse” in docs/safety.md."
				}
			</p>`,
	);

export function hiddenPhotoPage(nonce: string, row: Row, can: Array<string>, log: Array<Row>) {
	const path = `/photo/${row.id}`;
	const isDecided = row.decided_at !== null;
	const isShown = row.state === "clear";
	const them = can.filter((name) => ["suspend", "ban", "lift"].includes(name));
	const about = can.filter((name) => !them.includes(name));
	return shell(
		nonce,
		isShown ? "A photo you let others see" : "A hidden photo",
		html`<div class="card">
				<dl>
					<dt>From</dt>
					<dd><a href="/person/${row.person_id}">${theirs(row.name)}</a></dd>
					<dt>Suspended or banned</dt>
					<dd>${stoppedAs(row.stopped)}</dd>
					${
						isDecided
							? html`<dt>Decided</dt>
									<dd>
										${isShown ? "Others can see it" : "Kept hidden"}, on ${when(row.decided_at)}
									</dd>`
							: html`<dt>Asked</dt>
									<dd>${when(row.asked_at)}</dd>`
					}
					<dt>What the check said</dt>
					<dd>${theirs(row.said)}</dd>
					<dt>Photo</dt>
					<dd>
						${
							row.urgent !== null
								? html`Don’t open it: a child may be in danger.
										<a href="/report/${row.urgent}">Look at that report first</a>.`
								: row.is_unseen
									? "Don’t open it: something of this person’s is held. Leave it hidden."
									: html`<a class="button" href="${path}/view">View photo</a>`
						}
					</dd>
				</dl>
			</div>
			${row.is_unseen || isDecided ? "" : html`<p>Look before you decide, and answer their message by email.</p>`}
			${
				about.length > 0
					? html`${isDecided ? html`<h2>Change your decision</h2>` : ""}${buttons(path, about)}`
					: ""
			}
			${
				them.length > 0
					? html`<h2>The person</h2>
							${buttons(path, them, row.stopped === ", banned")}`
					: ""
			}
			${
				log.length > 0
					? html`<h2>What you did</h2>
							${history(log)}`
					: ""
			}`,
	);
}

const stopOf = ({ for_good, since }: Row) =>
	since === null ? undefined : for_good ? "Banned" : "Suspended";
export const chip = (row: Row, more = "") => {
	const stop = stopOf(row);
	return stop ? html`<span class="chip ${stop.toLowerCase()}">${stop}${more}</span>` : "";
};
const onDay = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "Europe/London",
});
export const dayOf = (seconds: Row[string] | undefined) => onDay.format(Number(seconds) * 1000);
const letters = new Intl.Segmenter("en-GB");
/** Never their photo: one of those shows only after a tap. */
export const initial = ({ name }: Row) => {
	const [first] = letters.segment(tidy(name ?? "?").trim());
	return html`<span class="initial" aria-hidden="true"
		>${first?.segment.toUpperCase() ?? "?"}</span
	>`;
};

const kinds: Record<WhichPeople, string> = {
	everyone: "Everyone",
	reported: "Reported",
	suspended: "Suspended",
	banned: "Banned",
};
type Shown = { name: string; which: WhichPeople; page: number; last: number; counts: Row };

/** Every account, whether it was reported or not. */
/** The words come in the form, never in the address. */
export const searchFor = (name: string, to: string, label: string) =>
	html`<div class="search">
			<input
				name="name"
				value="${name}"
				maxlength="100"
				aria-label="${label}"
				placeholder="${label}"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
			/>
			<button class="button">Find</button>
		</div>
		${name ? html`<p><a href="${to}">Clear the search</a></p>` : ""}`;

type Where = { page: number; last: number; all: number; first: number; shown: number };
/** The way to the page before and after, if there is more than one. */
export const pagesOf = (
	{ page, last, all, first, shown }: Where,
	go: (inside: string, to: number) => Html,
) =>
	last > 1
		? html`<div class="pages">
				${page > 1 ? go("Previous", page - 1) : html`<span></span>`}
				<span>${first + 1} to ${first + shown} of ${all}</span>
				${page < last ? go("Next", page + 1) : html`<span></span>`}
			</div>`
		: "";

export function peoplePage(
	nonce: string,
	people: Array<Row>,
	{ name, which, page, last, counts }: Shown,
) {
	// With a name they are buttons of the form, which keeps it out of the address. Without one they are
	// links, so that going back doesn't ask to send the form again.
	const go = (kind: string, inside: Html | string, show: WhichPeople, to = 1, isHere = false) => {
		const current = isHere ? raw(' aria-current="true"') : "";
		return name
			? html`<button class="${kind}" name="go" value="${show} ${to}" ${current}>${inside}</button>`
			: html`<a class="${kind}" href="/people?show=${show}&page=${to}" ${current}>${inside}</a>`;
	};
	const all = Number(counts[which]);
	const first = (page - 1) * peopleOnAPage;
	return shell(
		nonce,
		"People",
		html`<form method="post" action="/people">
			${searchFor(name, "/people", "Find by name or code")}
			<div class="tabs">
				${whichPeople.map((one) =>
					go("tab", html`${kinds[one]} <span>${counts[one]}</span>`, one, 1, one === which),
				)}
			</div>
			${which === "banned" ? html`<p><a href="/banned">Banned people who deleted their account</a></p>` : ""}
			${
				people.length === 0
					? html`<p class="muted">${name ? "Nobody here has that name or code." : "Nobody."}</p>`
					: html`<ul class="rows">
							${people.map(
								(row) =>
									html`<li>
										<a href="/person/${row.id}"
											>${initial(row)}<span class="who"
												><b>${theirs(row.name)}</b
												><small
													>${written(row.code)}, ${waysIn[String(row.ways)] ?? "no sign-in"}, joined
													${dayOf(row.created_at)}</small
												></span
											><span class="end"
												>${chip(row)}${row.reports ? html`<small>${countOf(Number(row.reports), "report", "reports")}</small>` : ""}</span
											></a
										>
									</li>`,
							)}
						</ul>`
			}
			${pagesOf({ page, last, all, first, shown: people.length }, (inside, to) => go("button", inside, which, to))}
		</form>`,
		{ tab: "/people" },
	);
}

/** People we banned who then deleted their account. */
export const bannedPage = (nonce: string, found: Array<Row>) =>
	shell(
		nonce,
		"Banned, account deleted",
		html`<p class="muted">
				People you banned who then deleted their account. They can’t make a new one with the same
				sign-in. If one of them writes to you, ask for their account code.
			</p>
			${
				found.length === 0
					? html`<p>There are none.</p>`
					: html`<ul class="rows">
							${found.map(
								({ hash, created_at, code, reason }) =>
									html`<li>
										<div class="act">
											<span class="who"
												><b>${written(code) ?? "No code"}</b
												><small
													>${reason === null ? "No reason" : reasonOf({ reason })}, deleted
													${when(created_at)}</small
												></span
											>${button(`/banned/${hash}`, "let-back")}
										</div>
									</li>`,
							)}
						</ul>`
			}`,
		{ back: { to: "/people?show=banned", name: "Banned people" } },
	);

const waysIn: Record<string, string> = {
	apple: "Apple",
	google: "Google",
	"apple, google": "Apple and Google",
};
/** What each does, in a line. The question after it says the rest. */
const aboutThem: Record<string, { title: string; does: string }> = {
	suspend: {
		title: "Suspend",
		does: "They can’t share, and nobody sees what they shared, until you lift it.",
	},
	ban: {
		title: "Ban for good",
		does: "Like a suspension, but not meant to end. They can’t start again with the same sign-in.",
	},
	lift: {
		title: "Let them share again",
		does: "Others see what they shared, as it is in their diary now.",
	},
};
export const personPage = (nonce: string, row: Row, reports: Array<Row>, can: Array<string>) =>
	shell(
		nonce,
		"A person",
		html`<dl class="card facts">
				<div>
					<dt>Account code</dt>
					<dd>${written(row.code)}</dd>
				</div>
				<div>
					<dt>Joined</dt>
					<dd>${dayOf(row.created_at)}</dd>
				</div>
				<div>
					<dt>Signs in with</dt>
					<dd>${waysIn[String(row.ways)] ?? "Nothing"}</dd>
				</div>
				<div>
					<dt>Shared lists</dt>
					<dd>${row.lists}</dd>
				</div>
				<div>
					<dt>Reports</dt>
					<dd>${row.reports}</dd>
				</div>
			</dl>
			${
				row.since === null
					? ""
					: html`<div class="card">
							<dl>
								<dt>Why</dt>
								<dd>${row.reason === null ? "You didn’t say" : reasonOf(row)}</dd>
								${
									row.for_good
										? ""
										: html`<dt>Until</dt>
												<dd>${row.until === null ? "You undo it" : when(row.until)}</dd>`
								}
								${
									row.note === null
										? ""
										: html`<dt>Your note</dt>
												<dd>${theirs(row.note)}</dd>`
								}
							</dl>
						</div>`
			}
			<h2>Account</h2>
			<ul class="rows">
				${can.map(
					(name) =>
						html`<li>
							<div class="act">
								<span class="who"
									><b>${aboutThem[name]?.title}</b><small>${aboutThem[name]?.does}</small></span
								>${button(`/person/${row.id}`, name, Boolean(row.for_good))}
							</div>
						</li>`,
				)}
			</ul>
			${
				reports.length > 0
					? html`<h2>Reports about them</h2>
							<ul class="rows">
								${reports.map(
									(report) =>
										html`<li>
											<a href="/report/${report.id}"
												><span class="who"
													><b>${reasonOf(report)}</b><small>${when(report.created_at)}</small></span
												><span class="end"
													>${report.handled_at === null ? html`<span class="chip">Waiting</span>` : html`<small>Closed</small>`}</span
												></a
											>
										</li>`,
								)}
							</ul>`
					: ""
			}`,
		{
			back: { to: "/people", name: "People" },
			heading: html`<div class="person">
				${initial(row)}
				<div>
					<h1>${theirs(row.name)}</h1>
					${chip(row, ` since ${dayOf(row.since)}`)}
				</div>
			</div>`,
		},
	);

export type Question = {
	name: string;
	back: string;
	will: string;
	seal: string;
	/** Said first, when it asks again. */
	problem?: string;
	/** For a switch, which way. */
	turn?: string;
	/** For undoing it, whether it was a ban. */
	isBanned?: boolean;
	/** What it needs beside the yes. */
	wants?: string;
	/** Asks why, and until when if it can end. */
	why?: { canEnd: boolean };
};
/** How long a suspension can last by itself, in days. */
export const lengths: Record<string, string> = {
	"": "Until I undo it",
	"7": "1 week",
	"30": "30 days",
	"90": "90 days",
};
export const isReason = (reason: unknown): reason is string =>
	typeof reason === "string" && Object.hasOwn(reasons, reason);
export const longestNote = 500;
const choice = (name: string, value: string, words: string, isChosen = false) =>
	html`<label class="choice"
		><input
			type="radio"
			name="${name}"
			value="${value}"
			required${isChosen ? raw(" checked") : ""}
		/>${words}</label
	>`;
const whyFields = (canEnd: boolean) =>
	html`<fieldset>
			<legend>Why</legend>
			${Object.entries(reasons).map(([value, words]) => choice("reason", value, words))}
		</fieldset>
		${
			canEnd
				? html`<fieldset>
						<legend>How long</legend>
						${Object.entries(lengths)
							// An object puts numbers first.
							.toSorted(([one], [other]) => Number(one) - Number(other))
							.map(([days, words]) => choice("days", days, words, days === ""))}
					</fieldset>`
				: ""
		}
		<label
			>Private note<textarea name="note" rows="3" maxlength="${longestNote}"></textarea
			><small
				>Only you see this. Don’t copy what they wrote. It goes when you undo this, or with the
				account.</small
			></label
		>`;

export const confirmPage = (
	nonce: string,
	{ name, back, will, seal, problem, wants, isBanned, turn, why }: Question,
) =>
	shell(
		nonce,
		`${turn ? `Turn ${turn} ${labelOf(name)}` : labelOf(name, isBanned)}`.replace(/\??$/, "?"),
		html`${problem ? html`<p class="card urgent" role="alert"><b>${problem}</b></p>` : ""}
			<p class="card">${will}</p>
			<form method="post">
				<input type="hidden" name="seal" value="${seal}" />
				${wants ? html`<label>Reference on the receipt<input name="more" required maxlength="100" autocomplete="off" autocapitalize="off" spellcheck="false" /></label>` : ""}
				${why ? whyFields(why.canEnd) : ""}
				<div class="actions">
					<button class="${labels[name]?.isStrong ? "button strong" : "button"}">
						${turn ? `Turn ${turn}` : labelOf(name, isBanned)}</button
					><a class="button" href="${back}">Cancel</a>
				</div>
			</form>`,
	);

export const messagePage = (nonce: string, title: string, words: string, back = "/") =>
	shell(
		nonce,
		title,
		html`<p>${words}</p>
			<p><a class="button" href="${back}">Go back</a></p>`,
	);
