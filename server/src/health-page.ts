import { html } from "hono/html";
import { freeLimits } from "./cloudflare-usage.ts";
import type { Usage } from "./cloudflare-usage.ts";
import { shell } from "./owner-page.ts";
import type { Row } from "./safety-lists.ts";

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

export type Health = {
	totals: Row;
	photos: { used: number; limit: number };
	features: Array<Asked>;
	usage: Usage | "no key" | undefined;
	switches: Array<Switch>;
};
export const healthPage = (nonce: string, { totals, photos, features, usage, switches }: Health) =>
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
