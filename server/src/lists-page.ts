import { written } from "./account-code.ts";
import { html } from "hono/html";
import {
	button,
	chip,
	countOf,
	dayOf,
	initial,
	pagesOf,
	searchFor,
	shell,
	theirs,
} from "./owner-page.ts";
import type { Row } from "./safety-lists.ts";

// Public lists, for the owner: the same as anyone sees of them in Discover, and never more.

type Page = { page: number; last: number; all: number; first: number };

export const listsPage = (
	nonce: string,
	lists: Array<Row>,
	{ name, ...where }: Page & { name: string },
) => {
	const go = (inside: string, to: number) =>
		name
			? html`<button class="button" name="go" value="${to}">${inside}</button>`
			: html`<a class="button" href="/lists?page=${to}">${inside}</a>`;
	return shell(
		nonce,
		"Public lists",
		html`<form method="post" action="/lists">
			${searchFor(name, "/lists", "Find by list or owner")}
			${
				lists.length === 0
					? html`<p class="muted">
							${name ? "No public list or owner has that in its name." : "There are none."}
						</p>`
					: html`<ul class="rows">
							${lists.map(
								(row) =>
									html`<li>
										<a href="/list/${row.id}"
											>${initial(row)}<span class="who"
												><b>${theirs(row.name)}</b
												><small
													>${theirs(row.owner)},
													${countOf(Number(row.visits), "visit", "visits")}</small
												></span
											><span class="end"
												>${chip(row)}${row.reports ? html`<span class="chip suspended">${countOf(Number(row.reports), "report", "reports")}</span>` : ""}</span
											></a
										>
									</li>`,
							)}
						</ul>`
			}
			${pagesOf({ ...where, shown: lists.length }, go)}
		</form>`,
		{ tab: "/lists" },
	);
};

/** One visit, with no more in it than anyone sees. */
export type Seen = {
	personId: string;
	id: string;
	who: string | null;
	place: string;
	month: string;
	score?: number;
	dishes: Array<string>;
	note?: string;
	photos: Array<string>;
};
export const listPage = (
	nonce: string,
	list: Row,
	{
		visits,
		can,
		reports,
		...where
	}: Page & {
		visits: Array<Seen>;
		can: Array<string>;
		reports: Array<Row>;
	},
) => {
	const path = `/list/${list.id}`;
	return shell(
		nonce,
		"A public list",
		html`<dl class="card facts">
				<div>
					<dt>Owner</dt>
					<dd>
						<a href="/person/${list.owner_id}">${theirs(list.owner)}</a>
						<small>${written(list.code)}</small>
					</dd>
				</div>
				<div>
					<dt>Made</dt>
					<dd>${dayOf(list.created_at)}</dd>
				</div>
			</dl>
			${
				list.since === null
					? ""
					: html`<p class="muted">Its owner is stopped, so nobody else sees this list now.</p>`
			}
			${
				reports.length > 0
					? html`<h2>Open reports</h2>
							<ul class="rows">
								${reports.map(
									({ id, created_at }) =>
										html`<li>
											<a href="/report/${id}"
												><span class="who"><b>Sent ${dayOf(created_at)}</b></span></a
											>
										</li>`,
								)}
							</ul>`
					: ""
			}
			<h2>The list</h2>
			<div class="actions">${can.map((name) => button(path, name))}</div>
			<h2>What everyone sees</h2>
			${
				visits.length === 0
					? html`<p class="muted">No visits.</p>`
					: visits.map(
							(visit) =>
								html`<div class="card">
									<p>
										<b>${theirs(visit.place)}</b
										>${visit.score === undefined ? "" : html`, ${visit.score}`}<br />
										<small>${theirs(visit.who)}, ${visit.month}</small>
									</p>
									${visit.dishes.length > 0 ? html`<p>${theirs(visit.dishes.join(", "))}</p>` : ""}
									${visit.note ? html`<p>${theirs(visit.note)}</p>` : ""}
									${
										visit.photos.length > 0
											? html`<div class="actions">
													${visit.photos.map(
														(_, index) =>
															html`<a
																class="button"
																href="${path}/photo/${encodeURIComponent(visit.personId)}/${encodeURIComponent(visit.id)}/${index}"
																>Photo ${index + 1}</a
															>`,
													)}
												</div>`
											: ""
									}
								</div>`,
						)
			}
			${pagesOf(
				{ ...where, shown: visits.length },
				(inside, to) => html`<a class="button" href="${path}?page=${to}">${inside}</a>`,
			)}
			<p class="muted">Comments aren’t here. A report shows the one it is about.</p>`,
		{ back: { to: "/lists", name: "Public lists" }, heading: html`<h1>${theirs(list.name)}</h1>` },
	);
};
