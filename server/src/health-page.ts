import { html } from "hono/html";
import { freeLimits } from "./cloudflare-usage.ts";
import type { Usage } from "./cloudflare-usage.ts";
import { countOf, shell } from "./owner-page.ts";
import type { Row } from "./safety-lists.ts";
import { isBefore } from "./too-old.ts";
import { lateAfter } from "./what-runs.ts";

// How TasteDiary is doing, for the owner: totals, limits, switches, and the services it needs.

const inWords = new Intl.NumberFormat("en-GB");
const gigabytes = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** From here on its bar changes colour. The emails about limits come at the same point. */
const near = 0.8;
type Bar = { name: string; used: number; limit: number; said: string };
const bar = ({ name, used, limit, said }: Bar) =>
	html`<li class="usage">
		<p><b>${name}</b><span>${said}</span></p>
		${
			limit > 0
				? html`<progress
						class="${used >= limit * near ? "near" : ""}"
						max="${limit}"
						value="${Math.min(used, limit)}"
						aria-label="${name}"
					></progress>`
				: ""
		}
	</li>`;
const counted = (name: string, used: number, limit: number, per: string) =>
	bar({
		name,
		used,
		limit,
		said: limit > 0 ? `${inWords.format(used)} of ${inWords.format(limit)} ${per}` : "Off",
	});

/** One that asks the AI. Money is in millionths of a dollar. */
export type Asked = { name: string; today: number; inAll: number; spent: number; money: number };
const asked = ({ name, today, inAll, spent, money }: Asked) =>
	inAll > 0 && money > 0
		? html`${counted(name, today, inAll, "today")}
			${bar({
				name: `${name}, cost`,
				used: spent,
				limit: money,
				said: `${dollars.format(spent / 1e6)} of ${dollars.format(money / 1e6)} this month`,
			})}`
		: counted(name, 0, 0, "");

export type Switch = {
	/** Its command, in `safety-actions.ts`. */
	command: string;
	name: string;
	isOn: boolean;
	/** What it does when it is off. */
	off: string;
	/** Why it can't be switched on here, if so. */
	missing?: string;
};
const switchRow = ({ command, name, isOn, off, missing }: Switch) =>
	html`<li>
		<div class="act">
			<span class="who"><b>${name}: ${isOn ? "on" : "off"}</b><small>${missing ?? off}</small></span
			>${missing ? "" : html`<a class="${isOn ? "button strong" : "button"}" href="/switch/${isOn ? "off" : "on"}/do/${command}">Turn ${isOn ? "off" : "on"}</a>`}
		</div>
	</li>`;

/** After this many days an open report comes close to the 5 business days that the app promises. */
const soon = 3;
const aDay = 24 * 60 * 60;
const ago = (at: number, now: number) => {
	const minutes = Math.max(0, Math.round((now - at) / 60));
	if (minutes < 60) {
		return `${countOf(minutes, "minute", "minutes")} ago`;
	}
	const hours = Math.floor(minutes / 60);
	return hours < 48
		? `${countOf(hours, "hour", "hours")} ago`
		: `${countOf(Math.floor(hours / 24), "day", "days")} ago`;
};
/** One fact, with a word in red if it needs a look, and what it is about. */
const fact = (name: string, said: string, problem?: string, does?: string) =>
	html`<li class="usage">
		<p>
			<b>${name}</b
			><span>${said}${problem ? html` <span class="chip banned">${problem}</span>` : ""}</span>
		</p>
		${does ? html`<small>${does}</small>` : ""}
	</li>`;
type Run = { name: string; does: string; at: number | undefined; late: number; none: string };
const lastRun = ({ name, does, at, late, none }: Run, now: number) =>
	at === undefined
		? fact(name, none, undefined, does)
		: fact(name, ago(at, now), now - at > late ? "Late" : undefined, does);
const numberIn = (value: Row[string] | undefined) => (value ? Number(value) : undefined);

/** The first version that uses tastediary.app. See docs/our-own-address.md. */
const ownAddressSince = "1.35.0";
/** The newest first, and those that don't say last. */
const newestFirst = (one: Row, other: Row) =>
	String(other.version ?? "").localeCompare(String(one.version ?? ""), "en", { numeric: true });
const versionRow = ({ version, devices }: Row) => {
	const said = countOf(Number(devices), "device", "devices");
	return version === null
		? fact(
				"Not known",
				said,
				undefined,
				"Not used since we began to note it on 27 December 2026, or older than 1.24.",
			)
		: fact(
				String(version),
				said,
				isBefore(String(version), ownAddressSince) ? "Earlier address" : undefined,
			);
};

export type Health = {
	/** From `howItRuns`. */
	runs: Row;
	/** From `versionsInUse`. */
	versions: Array<Row>;
	onGitHub: { backup?: number; places?: number };
	now: number;
	totals: Row;
	photos: { used: number; limit: number };
	features: Array<Asked>;
	usage: Usage | "no key" | undefined;
	switches: Array<Switch>;
};
export const healthPage = (
	nonce: string,
	{ totals, runs, versions, onGitHub, now, photos, features, usage, switches }: Health,
) =>
	shell(
		nonce,
		"Health",
		html`<dl class="totals">
				<div>
					<dt>Accounts</dt>
					<dd>${totals.people}</dd>
				</div>
				<div>
					<dt>New this week</dt>
					<dd>${totals.fresh}</dd>
				</div>
				<div>
					<dt>Public lists</dt>
					<dd>${totals.lists}</dd>
				</div>
			</dl>
			<h2>Waiting</h2>
			<ul class="rows">
				${fact(
					"Open reports",
					runs.oldest ? `${runs.reports}, oldest ${ago(Number(runs.oldest), now)}` : "None",
					runs.oldest && now - Number(runs.oldest) > soon * aDay ? "Answer soon" : undefined,
				)}
				${fact("Photos unchecked for an hour", runs.photos ? String(runs.photos) : "None", runs.photos ? "Stuck" : undefined)}
			</ul>
			<h2>Automatic jobs</h2>
			<p class="muted">
				These run by themselves. Each shows when it last finished without a problem, and “Late” if
				that is too long ago.
			</p>
			<ul class="rows">
				${[
					{
						name: "Database backup",
						does: "Copies every account and diary, without photos, each night. Each copy is kept for 29 days, in case something breaks.",
						at: onGitHub.backup,
						late: lateAfter.backup,
						none: "GitHub names none",
					},
					{
						name: "UK places update",
						does: "Fetches new and changed places to eat and drink on the 28th of each month, for the map and search.",
						at: onGitHub.places,
						late: lateAfter.places,
						none: "GitHub names none",
					},
					{
						name: "Clean-up and reminders",
						does: "Deletes what the privacy page says we don’t keep, and emails you about reports that still wait. Runs at 7:00, 13:00 and 19:00 UTC.",
						at: numberIn(runs.daily),
						late: lateAfter.daily,
						none: "Not yet",
					},
					{
						name: "Every-minute checks",
						does: "Sends shared photos to be checked, and ends suspensions whose time is up. Noted here every 10 minutes.",
						at: numberIn(runs.minute),
						late: lateAfter.minute,
						none: "Not yet",
					},
				].map((run) => lastRun(run, now))}
			</ul>
			<h2>Problems</h2>
			<ul class="rows">
				${fact("Server errors today", typeof usage === "object" ? inWords.format(usage.errors) : "Unknown")}
				${fact("Notifications not sent in 7 days", inWords.format(Number(runs.notices)))}
				${runs.reasons ? fact("Why", String(runs.reasons)) : ""}
			</ul>
			<h2>App versions</h2>
			<p class="muted">
				Devices that were used in the last 30 days, by the version of the app they had. Those before
				${ownAddressSince} need the earlier address, so it can go once there are none.
			</p>
			<ul class="rows">
				${versions.length === 0 ? fact("None yet", "") : versions.toSorted(newestFirst).map(versionRow)}
			</ul>
			<h2>Limits we set</h2>
			<ul class="rows">
				${counted("Photo checks", photos.used, photos.limit, "this month")} ${features.map(asked)}
			</ul>
			<h2>Cloudflare’s free limits</h2>
			${
				usage === undefined
					? html`<p class="muted">Cloudflare didn’t answer. Try again in a minute.</p>`
					: usage === "no key"
						? html`<p class="muted">
								The server has no key to read this yet. docs/architecture.md says how to add it,
								under Secrets.
							</p>`
						: html`<ul class="rows">
									${counted("Requests", usage.requests, freeLimits.requests, "today")}
									${counted("Database rows read", usage.rowsRead, freeLimits.rowsRead, "today")}
									${counted("Database rows written", usage.rowsWritten, freeLimits.rowsWritten, "today")}
									${bar({
										name: "Files",
										used: usage.bytes,
										limit: freeLimits.bytes,
										said: `${gigabytes.format(usage.bytes / 1e9)} of ${gigabytes.format(freeLimits.bytes / 1e9)} GB`,
									})}
								</ul>
								<p class="muted">
									For everything in the account, also what isn’t TasteDiary. Days are in UTC.
								</p>`
			}
			<h2>Switches</h2>
			<ul class="rows">
				${switches.map(switchRow)}
			</ul>
			<h2>Services</h2>
			<ul class="rows">
				<li>
					<a href="/services"
						><span class="who"
							><b>What we rely on</b
							><small>What each is for, and where it says how it is doing</small></span
						></a
					>
				</li>
			</ul>`,
		{ tab: "/health" },
	);

/** The same as in docs/outside-services.md, which says what to do when one stops. */
const services: Array<{ name: string; use: string; status?: string; hasUsage?: true }> = [
	{
		name: "Cloudflare",
		use: "The server, database, photos and emails",
		status: "https://www.cloudflarestatus.com/",
		hasUsage: true,
	},
	{
		name: "Cloudflare Workers AI",
		use: "What should I order? and logging by voice",
		status: "https://www.cloudflarestatus.com/",
		hasUsage: true,
	},
	{
		name: "Google Cloud Vision",
		use: "Checking photos",
		status: "https://status.cloud.google.com/",
		hasUsage: true,
	},
	{
		name: "Apple",
		use: "Sign-in, notifications and TestFlight",
		status: "https://developer.apple.com/system-status/",
	},
	{
		name: "Google sign-in",
		use: "Signing in",
		status: "https://www.google.com/appsstatus/dashboard/",
	},
	{ name: "OpenFreeMap", use: "The map. It has no limit, and no page about how it is doing" },
	{ name: "Overture Maps", use: "UK places, once a month" },
	{
		name: "GitHub",
		use: "Checks, deploys, builds and the nightly copy",
		status: "https://www.githubstatus.com/",
	},
];
export const servicesPage = (nonce: string) =>
	shell(
		nonce,
		"What we rely on",
		html`<ul class="rows">
				${services.map(
					({ name, use, status, hasUsage }) =>
						html`<li>
							<div class="act">
								<span class="who"
									><b>${name}</b
									><small>${use}${hasUsage ? ". Its usage is under Health" : ""}</small></span
								>${status ? html`<a class="button" href="${status}" rel="noreferrer">Status</a>` : ""}
							</div>
						</li>`,
				)}
			</ul>
			<p class="muted">The others don’t tell us how much we use.</p>`,
		{ back: { to: "/health", name: "Health" } },
	);
