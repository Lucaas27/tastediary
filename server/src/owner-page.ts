import { html, raw } from "hono/html";
import { inDanger, mostPeople, subjectOf, tidy } from "./safety-lists.ts";
import type { Row } from "./safety-lists.ts";
import { look } from "./web-page.ts";

// What the owner's page for reports looks like. `html` escapes everything put into it, and nothing here
// may use `raw` for what someone wrote. The page has no scripts at all.

type Html = ReturnType<typeof html>;

const style = `${look}
:root { --line: #38405a; --danger: #ffb4ab; --danger-back: #43232a; --button: #2c3550; }
@media (prefers-color-scheme: light) {
	:root { --line: #d3d9e6; --danger: #a3182a; --danger-back: #fdecee; --button: #ffffff; }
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
pre { margin: 0; font: .88em/1.5 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }`;

const shell = (nonce: string, title: string, inside: Html, isHome = false) =>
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
					${isHome ? "" : html`<nav><a href="/">All reports</a></nav>`}
					<h1>${title}</h1>
					${inside}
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
const theirs = (words: Row[string] | undefined) => html`<bdi>${tidy(words ?? null)}</bdi>`;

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
	lift: { button: "Lift", done: "Suspension or ban lifted" },
	"show-photo": { button: "Show", done: "Hidden photo shown" },
	"keep-hidden": { button: "Keep hidden", done: "Photo kept hidden" },
	"hide-photo": { button: "Hide again", done: "Photo hidden again" },
};
export const labelOf = (name: string) => labels[name]?.button ?? name;

const button = (path: string, name: string) =>
	html`<a class="${labels[name]?.isStrong ? "button strong" : "button"}" href="${path}/do/${name}"
		>${labelOf(name)}</a
	>`;
const buttons = (path: string, names: Array<string>) =>
	names.length > 0
		? html`<div class="actions">${names.map((name) => button(path, name))}</div>`
		: "";

const countOf = (many: number, one: string, more: string) => `${many} ${many === 1 ? one : more}`;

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
			<div class="actions"><a class="button" href="/people">People</a></div>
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
		true,
	);
}

const history = (log: Array<Row>, hasLinks = false) =>
	html`<ul>
		${log.map(({ action, about, done_at, via, is_photo }) => {
			const done = labels[String(action)]?.done ?? tidy(action ?? null);
			return html`<li>
				${hasLinks && about !== null ? html`<a href="${is_photo ? "/photo" : "/report"}/${about}">${done}</a>` : done}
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
						${buttons(path, them)}`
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
							${buttons(path, them)}`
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

const howStopped = ({ for_good, since }: Row) =>
	since === null ? "No" : `${for_good ? "Banned" : "Suspended"} on ${when(since)}`;

/** Every account, whether it was reported or not. */
export const peoplePage = (nonce: string, people: Array<Row>, name: string) =>
	shell(
		nonce,
		"People",
		html`<form method="post" action="/people">
				<label
					>Name<input
						name="name"
						value="${name}"
						maxlength="100"
						autocomplete="off"
						autocapitalize="off"
						spellcheck="false"
				/></label>
				<div class="actions">
					<button class="button">Find</button
					>${name ? html`<a class="button" href="/people">Show all</a>` : ""}
				</div>
			</form>
			${people.length === 0 ? html`<p class="muted">Nobody has that in their name.</p>` : ""}
			<ul class="cards">
				${people.slice(0, mostPeople).map(
					(row) =>
						html`<li>
							<a href="/person/${row.id}"
								><b>${theirs(row.name)}</b
								><small
									>Joined
									${when(row.created_at)}${row.since === null ? "" : html`. ${howStopped(row)}`}${row.reports ? html`. ${countOf(Number(row.reports), "report", "reports")}` : ""}</small
								></a
							>
						</li>`,
				)}
			</ul>
			${people.length > mostPeople ? html`<p class="muted">These are the newest ${mostPeople}. Look for a name to find others.</p>` : ""}`,
	);

const waysIn: Record<string, string> = {
	apple: "Apple",
	google: "Google",
	"apple, google": "Apple and Google",
};
export const personPage = (nonce: string, row: Row, reports: Array<Row>, can: Array<string>) =>
	shell(
		nonce,
		"A person",
		html`<nav><a href="/people">All people</a></nav>
			<div class="card">
				<dl>
					<dt>Name</dt>
					<dd>${theirs(row.name)}</dd>
					<dt>Joined</dt>
					<dd>${when(row.created_at)}</dd>
					<dt>Signs in with</dt>
					<dd>${waysIn[String(row.ways)] ?? "Nothing"}</dd>
					<dt>Lists of theirs that others can open</dt>
					<dd>${row.lists}</dd>
					<dt>Suspended or banned</dt>
					<dd>${howStopped(row)}</dd>
				</dl>
			</div>
			${buttons(`/person/${row.id}`, can)}
			${
				reports.length > 0
					? html`<h2>Reports about them</h2>
							<ul class="cards">
								${reports.map(
									(report) =>
										html`<li>
											<a href="/report/${report.id}"
												><b>${reasonOf(report)}</b
												><small
													>${when(report.created_at)}.
													${report.handled_at === null ? "Waiting" : "Closed"}</small
												></a
											>
										</li>`,
								)}
							</ul>`
					: ""
			}`,
	);

export type Question = {
	name: string;
	back: string;
	will: string;
	seal: string;
	/** Said first, when it asks again. */
	problem?: string;
	/** What it needs beside the yes. */
	wants?: string;
};
export const confirmPage = (nonce: string, { name, back, will, seal, problem, wants }: Question) =>
	shell(
		nonce,
		`${labelOf(name)}?`,
		html`${problem ? html`<p class="card urgent" role="alert"><b>${problem}</b></p>` : ""}
			<p class="card">${will}</p>
			<form method="post" action="${back}/do/${name}">
				<input type="hidden" name="seal" value="${seal}" />
				${wants ? html`<label>Reference on the receipt<input name="more" required maxlength="100" autocomplete="off" autocapitalize="off" spellcheck="false" /></label>` : ""}
				<div class="actions">
					<button class="${labels[name]?.isStrong ? "button strong" : "button"}">
						${labelOf(name)}</button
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
