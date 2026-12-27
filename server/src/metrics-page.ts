import { html } from "hono/html";
import { names, spans } from "./metrics.ts";
import type { Metrics, Point, Series, Weekly } from "./metrics.ts";
import { shell } from "./owner-page.ts";

// Whether people come back, and how much they use the app, for the owner. Charts are drawn here, because
// the page runs no scripts.

const inWords = new Intl.NumberFormat("en-GB");
const shortDay = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
});
const shortMonth = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });
const said = (format: Intl.DateTimeFormat, day: string) =>
	format.format(new Date(`${day}T00:00:00Z`));

const percent = (some: number, of: number) => `${Math.round((some / of) * 100)}%`;
/** Such as 39%, or nothing if there was nobody to count. */
const share = ({ some, of }: Point) => (of ? percent(some, of) : "");
const people = (many: number) => (many === 1 ? "person" : "people");

const width = 366;
const height = 180;
const base = height - 26;
const tallest = base - 42;
/** Up to so many bars have room for words of their own. */
const roomFor = 8;

type Chart = {
	label: string;
	points: Array<Point>;
	nameOf: (point: Point) => string;
	/** What the bar shows: people who did something out of everyone, their share, or a number alone. */
	shows: "both" | "share" | "some";
};
function chart({ label, points, nameOf, shows }: Chart) {
	const heightOf = (point: Point) =>
		shows === "both"
			? (point.of ?? point.some)
			: shows === "share"
				? point.some / (point.of || 1)
				: point.some;
	const top = Math.max(...points.map(heightOf), shows === "share" ? 0.01 : 1);
	const slot = width / Math.max(points.length, 4);
	const wide = Math.min(28, slot * 0.62);
	const isRoomy = points.length <= roomFor;
	const round = Math.min(4, wide / 2);
	const bar = (kind: string, x: number, value: number) => {
		const tall = (value / top) * tallest;
		const corner = Math.min(round, tall);
		return tall > 0
			? html`<path
					class="${kind}"
					d="M${x} ${base}v${corner - tall}q0 ${-corner} ${corner} ${-corner}h${wide - 2 * corner}q${corner} 0 ${corner} ${corner}V${base}z"
				/>`
			: "";
	};
	return html`<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">
			<path class="floor" d="M0 ${base}H${width}" />
			${points.map((point, index) => {
				const middle = slot * (index + 0.5);
				const isLast = index === points.length - 1;
				const isNamed = isRoomy || isLast || index === 0 || index === Math.floor(points.length / 2);
				// Words at either end stay inside the picture.
				const [at, anchor] =
					isRoomy || (index > 0 && !isLast)
						? [middle, "middle"]
						: isLast
							? [width, "end"]
							: [0, "start"];
				const above = base - (heightOf(point) / top) * tallest;
				const [main, more] =
					shows === "some" || !point.of
						? [inWords.format(point.some), ""]
						: [share(point), `${point.some}/${point.of}`];
				return html`${shows === "both" ? bar("all", middle - wide / 2, point.of ?? 0) : ""}${bar(
					shows === "both" || isLast ? "now" : "then",
					middle - wide / 2,
					shows === "share" ? heightOf(point) : point.some,
				)}${
					isRoomy || isLast
						? html`<text
									class="value"
									x="${at}"
									y="${above - (more ? 20 : 7)}"
									text-anchor="${anchor}"
									>${main}</text
								>
								${more ? html`<text x="${at}" y="${above - 7}" text-anchor="${anchor}">${more}</text>` : ""}`
						: ""
				}${isNamed ? html`<text x="${at}" y="${height - 6}" text-anchor="${anchor}">${nameOf(point)}</text>` : ""}`;
			})}
		</svg>
		<details>
			<summary>Show the numbers</summary>
			<table>
				${points.toReversed().map(
					(point) =>
						html`<tr>
							<th scope="row">${nameOf(point)}</th>
							<td>
								${point.of === undefined ? inWords.format(point.some) : `${point.some} of ${point.of}`}
							</td>
							<td>${share(point)}</td>
						</tr>`,
				)}
			</table>
		</details>`;
}

/** The same bars, small, beside a number that the words already give. */
function small(points: Array<Point>) {
	const top = Math.max(1, ...points.map(({ some }) => some));
	const slot = 80 / Math.max(points.length, roomFor);
	const first = 80 - slot * points.length;
	return html`<svg class="spark" viewBox="0 0 80 30" aria-hidden="true">
		${points.map(({ some }, index) => {
			const tall = some > 0 ? Math.max(2, (some / top) * 30) : 1;
			return html`<rect
				class="${index === points.length - 1 ? "now" : "then"}"
				x="${first + slot * index}"
				y="${30 - tall}"
				width="${slot * 0.7}"
				height="${tall}"
			/>`;
		})}
	</svg>`;
}

/** What a number did since the same days of last week. */
function change({ points, before }: Series) {
	const some = points.at(-1)?.some ?? 0;
	if (before === undefined) {
		return "";
	}
	if (some === before) {
		return "same";
	}
	if (before <= 0) {
		return "was 0";
	}
	const percents = Math.round(((some - before) / before) * 100);
	return `${percents > 0 ? "+" : "−"}${Math.abs(percents)}%`;
}

const isPresent = (point: Point, points: Array<Point>) => point === points.at(-1);
const nameOfWeek = (points: Array<Point>) => (point: Point) =>
	isPresent(point, points) ? "Now" : said(shortDay, point.start);

const choice = (path: string, weeks: number) =>
	html`<nav class="tabs" aria-label="How far back">
		${spans.map(
			(span) =>
				html`<a
					class="tab"
					${span.weeks === weeks ? html` aria-current="page"` : ""}
					href="${path}?weeks=${span.weeks}"
					>${span.name}</a
				>`,
		)}
	</nav>`;

function cameBack(points: Array<Point>) {
	const { some, of = 0 } = points.at(-1) ?? { some: 0 };
	return html`<section class="card chart">
		${
			of > 0
				? html`<h2 class="big">
							<strong>${some} of ${of} ${people(of)}</strong> came back this week,
							${percent(some, of)}
						</h2>
						<p class="muted">
							${of} ${people(of)} had joined before this week. ${some} of them used the app again
							since Monday.
						</p>`
				: html`<h2 class="big">Nobody had joined before this week</h2>
						<p class="muted">From next week, this shows how many people came back.</p>`
		}
		<p class="key">
			<span><i class="now"></i>Came back</span
			><span><i class="all"></i>Everyone who had joined</span>
		</p>
		${chart({
			label: "People who came back each week, of everyone who had joined",
			points,
			nameOf: nameOfWeek(points),
			shows: "both",
		})}
	</section>`;
}

function stayedOn(points: Array<Point>) {
	const last = points.at(-1);
	if (!last) {
		return html`<section class="card chart">
			<h2 class="big">Who stays for a month</h2>
			<p class="muted">This begins once the first people have had an account for a month.</p>
		</section>`;
	}
	const { some, of = 0 } = last;
	return html`<section class="card chart">
		<h2 class="big">
			<strong>${some} of ${of} ${people(of)}</strong> stayed for a month, ${percent(some, of)}
		</h2>
		<p class="muted">
			${of} ${people(of)} joined in ${said(longMonth, last.start)} and ${of === 1 ? "has" : "have"}
			had a month since. ${some} of them used the app after that.
		</p>
		${chart({
			label: "People who still used the app a month after joining, by the month they joined",
			points,
			nameOf: ({ start }) => said(shortMonth, start),
			shows: "share",
		})}
	</section>`;
}

const inOrder: Array<Weekly> = [
	"joined",
	"logged",
	"visits",
	"sharing",
	"voice",
	"order",
	"deleted",
];
export const isWeekly = (what: string): what is Weekly => Object.hasOwn(names, what);

function row(what: Weekly, series: Series, weeks: number) {
	const last = series.points.at(-1);
	const [figure, more] =
		what === "logged"
			? last?.of
				? [`${last.some} of ${last.of}`, share(last)]
				: ["None", ""]
			: [inWords.format(last?.some ?? 0), change(series)];
	return html`<li>
		<a href="/metrics/${what}?weeks=${weeks}"
			><span class="who"><b>${names[what]}</b></span
			>${small(series.points)}<span class="figure"
				><strong>${figure}</strong><small>${more}</small></span
			></a
		>
	</li>`;
}

export const metricsPage = (nonce: string, { back, stayed, weekly }: Metrics, weeks: number) =>
	shell(
		nonce,
		"Metrics",
		html`${choice("/metrics", weeks)} ${cameBack(back)} ${stayedOn(stayed)}
			<h2>Each week</h2>
			<p class="muted">
				This week so far, and the change from the same days last week. Tap one to see its full
				chart.
			</p>
			<ul class="rows">
				${inOrder.map((what) => row(what, weekly[what], weeks))}
			</ul>
			<p class="muted">
				Only people with an account are counted, and nobody is named. Weeks start on Monday, in UTC.
				Came back, sharing, voice, What should I order? and deleted accounts are counted since 27
				December 2026.
			</p>`,
		{ tab: "/metrics" },
	);

/** What each of them counts, on its own page. */
const about: Record<Weekly, string> = {
	joined: "Accounts made each week. Those deleted since aren’t in it.",
	logged:
		"Of the people who joined in a week, how many logged a visit within 7 days, or brought one from before. A week shows once everyone in it has had 7 days.",
	visits:
		"Visits added to a diary each week, whenever the visit was. Those deleted since aren’t in it.",
	sharing: "People in a list with at least one other person, at the end of each week.",
	voice: "How often a visit was logged by voice.",
	order: "How often someone asked for a suggestion from a menu.",
	deleted:
		"Accounts that people deleted. Those who said no to the terms at the start aren’t in it.",
};
export function weeklyPage(nonce: string, what: Weekly, { points }: Series, weeks: number) {
	const isShare = what === "logged";
	return shell(
		nonce,
		names[what],
		html`${choice(`/metrics/${what}`, weeks)}
			<section class="card chart">
				<p class="muted">${about[what]}</p>
				${
					points.length > 0
						? chart({
								label: `${names[what]}, each week`,
								points,
								nameOf: isShare ? ({ start }) => said(shortDay, start) : nameOfWeek(points),
								shows: isShare ? "share" : "some",
							})
						: html`<p>Nothing to show yet.</p>`
				}
			</section>`,
		{ back: { to: `/metrics?weeks=${weeks}`, name: "Metrics" } },
	);
}
