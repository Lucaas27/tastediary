import { Hono } from "hono";
import { newKey } from "./keys.ts";
import { notTooManyPages } from "./not-too-often.ts";

// The page that a link to a planned visit opens for someone without the app. The code comes after the #
// in the link, which browsers keep to themselves, so this page is the same for everyone. Its script asks
// `/plans/look` for the plan. With the app, iOS opens it there instead: see app-links.ts.

export const planPage = new Hono<{ Bindings: Cloudflare.Env }>();

planPage.get("/plan", notTooManyPages, (c) => {
	const nonce = newKey();
	return c.html(page(nonce), 200, {
		"Content-Security-Policy": [
			"default-src 'none'",
			"connect-src 'self'",
			`script-src 'nonce-${nonce}'`,
			`style-src 'nonce-${nonce}'`,
			"base-uri 'none'",
			"form-action 'none'",
			"frame-ancestors 'none'",
		].join("; "),
		"Cache-Control": "no-store, no-transform",
		"Referrer-Policy": "no-referrer",
		"X-Content-Type-Options": "nosniff",
		"X-Robots-Tag": "noindex, nofollow",
	});
});

const title = "You’re invited out";
const over = "The day may be over, or the plan may have changed. Ask whoever sent it to you.";

// The colours and measures are those of join-page.ts. Everything that people wrote goes in as text, never
// as HTML.
const page = (nonce: string) => `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="dark light">
<title>${title}</title>
<meta name="description" content="Open this to see where and when.">
<meta property="og:title" content="${title}">
<meta property="og:description" content="Open this to see where and when.">
<meta property="og:site_name" content="TasteDiary">
<style nonce="${nonce}">
:root { --background: #171b27; --ink: #f3f5fb; --muted: #a9b1c6; --accent: #aebbff; --on-accent: #161c3d; }
@media (prefers-color-scheme: light) {
	:root { --background: #ffffff; --ink: #171c2b; --muted: #59627a; --accent: #3b4cc0; --on-accent: #ffffff; }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--background); color: var(--ink); font: 1.0625rem/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
@supports (-webkit-touch-callout: none) {
	html { font: -apple-system-body; }
	body { font-family: system-ui, sans-serif; font-size: min(1rem, 34px); }
}
main { max-width: 28rem; margin: 0 auto; padding: 64px 20px 40px; }
h1 { margin: 0 0 8px; font-size: min(1.765em, 11vw); line-height: 1.2; }
h2 { margin: 40px 0 4px; font-size: 1.12em; }
p { margin: 0; color: var(--muted); }
#when { margin-top: 20px; color: var(--ink); font-size: 1.12em; font-weight: 600; }
#who { margin-bottom: 8px; }
.button { display: block; width: 100%; margin-top: 28px; padding: 16px; border: 0; border-radius: 18px; background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; text-align: center; text-decoration: none; cursor: pointer; }
.quiet { margin-top: 12px; background: none; box-shadow: inset 0 0 0 2px var(--accent); color: var(--accent); }
.button:focus-visible { outline: 3px solid var(--ink); outline-offset: 3px; }
footer { display: flex; justify-content: center; gap: 24px; margin-top: 40px; font-size: .84em; }
footer a { min-height: 44px; color: var(--muted); }
[hidden] { display: none; }
</style>
</head>
<body>
<main>
<p id="opening" role="status" hidden>Opening your invitation…</p>
<div id="plan" hidden>
<p id="who"></p>
<h1 id="place"></h1>
<p id="address"></p>
<p id="when"></p>
<a id="open" class="button">Add it in TasteDiary</a>
<a id="maps" class="button quiet" rel="noreferrer">Open in Maps</a>
<h2>Don’t have the app?</h2>
<p>TasteDiary is a free iPhone app for the places you eat and drink. Get it, then open this link again.</p>
<a class="button quiet" href="https://apps.apple.com/gb/app/id6851257019" rel="noreferrer">Get TasteDiary</a>
</div>
<div id="gone" hidden><h1>This link doesn’t work now</h1><p>${over}</p></div>
<div id="broken" hidden><h1>Part of this link is missing</h1><p>Open the whole link from the message it came in, or ask whoever sent it for a new one.</p></div>
<div id="trouble" hidden><h1>Your invitation didn’t open</h1><p>Check your signal, or try again in a minute.</p><button type="button" id="again" class="button">Try again</button></div>
<noscript><h1>${title}</h1><p>This page needs JavaScript to open your invitation. Turn it on, then open the link again.</p></noscript>
<footer><a href="/help">Report a problem</a><a href="/privacy">Privacy</a></footer>
</main>
<script nonce="${nonce}">${script}</script>
</body>
</html>
`;

const script = String.raw`
const $ = (id) => document.getElementById(id);
const show = (shown) => {
	for (const id of ["opening", "plan", "gone", "broken", "trouble"]) $(id).hidden = id !== shown;
};
/** "19:30" as "7.30pm". */
const clock = (at) => {
	const [hour, minutes] = at.split(":");
	return (hour % 12 || 12) + (minutes === "00" ? "" : "." + minutes) + (hour < 12 ? "am" : "pm");
};
let turn = 0;
async function open() {
	const mine = (turn += 1);
	const code = location.hash.slice(1);
	if (!/^[\w-]{43}$/.test(code)) return show("broken");
	show("opening");
	try {
		const response = await fetch("/plans/look", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ code }),
		});
		const plan = response.ok ? await response.json() : undefined;
		if (mine !== turn) return;
		if (response.status === 404) return show("gone");
		if (!plan) return show("trouble");
		const { place, on, at, from } = plan;
		const day = new Date(on + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
		$("who").textContent = (from || "A friend") + " wants to go with you";
		$("place").textContent = place.name;
		$("address").textContent = place.address || "";
		$("when").textContent = day + ", " + clock(at);
		$("open").href = "tastediary://plan?code=" + code;
		$("maps").href = "https://maps.apple.com/?q=" + encodeURIComponent(place.name) +
			(place.position ? "&ll=" + place.position.latitude + "," + place.position.longitude : "");
		show("plan");
	} catch {
		if (mine === turn) show("trouble");
	}
}
$("again").addEventListener("click", open);
addEventListener("hashchange", open);
open();
`;
