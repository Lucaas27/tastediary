import { Hono } from "hono";
import { newKey } from "./keys.ts";
import { notTooManyPages } from "./not-too-often.ts";
import { siteFiles } from "./site-files.ts";
import { foods, grounds } from "./surprise-drawings.ts";
import { surpriseScript } from "./surprise-script.ts";
import { hasSurprises } from "./surprises.ts";

// The page that the guest of a surprise dinner opens. The code comes after the # in the link, which
// browsers keep to themselves, so this server can't know which dinner it is for, and this page is the
// same for everyone. Its script then asks for the invitation: see surprise-script.ts and surprises.ts.

/** Where the page sends people for the app. */
const appStore = "https://apps.apple.com/gb/app/id6851257019";

export const surprisePage = new Hono<{ Bindings: Cloudflare.Env }>();

surprisePage.get("/surprise", notTooManyPages, async (c) => {
	const nonce = newKey();
	// If the database doesn't answer, the script goes on asking.
	const isOn = await hasSurprises(c.env).catch(() => true);
	return c.html(page(nonce, isOn), 200, {
		"Content-Security-Policy": [
			"default-src 'none'",
			...(isOn ? ["connect-src 'self'", `script-src 'nonce-${nonce}'`] : []),
			"font-src 'self'",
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

// The colours and measures are those of the approved design. Words grow with the iPhone's text size, up
// to twice as large, as in web-page.ts, and what is around them is in pixels.
const look = `@font-face { font-family: Onest; font-weight: 100 900; font-display: swap; src: url(${siteFiles["onest.woff2"]}) format("woff2"); }
:root { color-scheme: dark; --page: #171b27; --ink: #f3f5fb; --card: #222838; --field: #171b27; --muted: #a9b1c6; --accent: #aebbff; --on-accent: #161c3d; --line: #343d54; --dip: clamp(36px, 12vw, 96px); }
@media (prefers-color-scheme: light) {
	:root { color-scheme: light; --page: #fff; --ink: #171c2b; --card: #f2f4f9; --field: #fff; --muted: #59627a; --accent: #3b4cc0; --on-accent: #fff; --line: #e3e7f1; }
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--page); color: var(--ink); font: 1.0625rem/1.4 Onest, system-ui, sans-serif; overflow-x: hidden; overflow-wrap: anywhere; }
@supports (-webkit-touch-callout: none) {
	html { font: -apple-system-body; }
	body { font-family: Onest, system-ui, sans-serif; font-size: min(1rem, 34px); }
}
h1, p, ol { margin: 0; padding: 0; }
b { font-weight: 600; }
svg { display: block; flex: none; }
.in { position: relative; max-width: 448px; margin: 0 auto; padding: 0 20px; }
.hero { position: relative; overflow: hidden; background: #3b4cc0; color: #fff; padding-bottom: calc(var(--dip) + 14px); }
.rings { position: absolute; left: 50%; top: -551px; width: 764px; height: 764px; margin-left: -382px; }
.food { position: absolute; inset: 0; opacity: 0; }
.food svg { position: absolute; left: calc(50% - 114px); top: 22px; width: 330px; height: 220px; overflow: visible; }
.open .food { opacity: 1; }
${grounds}
.shade { position: absolute; inset: 0; background: linear-gradient(rgb(12 15 24 / .6), transparent 84px, transparent 38%, rgb(12 15 24 / .72)); opacity: .8; }
.open .shade { opacity: 1; }
.from { display: flex; align-items: center; gap: 9px; min-height: 46px; padding-top: 18px; font-size: .9em; text-shadow: 0 1px 6px rgb(12 15 24 / .8); }
.from svg { width: 28px; height: 28px; border-radius: 8px; }
.dish { width: 270px; max-width: 100%; height: 191px; margin: -2px auto 8px; overflow: visible; }
.lid { transform-box: fill-box; transform-origin: 100% 100%; }
.open .lid { transform: translate(40px, -170px) rotate(26deg); }
.open .dish { opacity: 0; }
h1 { font-weight: 600; font-size: min(2.1em, 11vw); line-height: 1.12; letter-spacing: -.01em; text-wrap: balance; }
#where { margin-top: 5px; font-size: .92em; }
.rim { position: absolute; left: 0; bottom: 0; width: 100%; height: var(--dip); overflow: visible; }
.rim .under { fill: var(--page); }
.rim .edge { fill: none; stroke: var(--accent); stroke-width: 3; vector-effect: non-scaling-stroke; }
main { padding-bottom: 32px !important; }
.seat { position: absolute; z-index: 1; left: 50%; top: -52px; width: 104px; height: 104px; margin-left: -52px; display: grid; place-items: center; border-radius: 50%; background: var(--page); }
.mark { width: 84px; height: 84px; display: grid; place-items: center; border-radius: 50%; background: #f0b45f; color: #2a1a05; }
.sides { container-type: inline-size; margin-bottom: 8px; }
.pair { display: flex; justify-content: space-between; min-height: 60px; }
.sides p { width: calc(50% - 60px); color: var(--muted); font-size: .84em; overflow-wrap: break-word; }
.sides p + p { text-align: right; }
.sides b { display: block; color: var(--ink); font-size: 1.2em; line-height: 1.3; }
/* No room beside the cup on the smallest phones, or with large text. */
@container (max-width: 17.5em) {
	.pair { flex-wrap: wrap; gap: 12px; padding-top: 60px; }
	.sides p, .sides p + p { width: 100%; text-align: center; }
}
@media (min-width: 560px) { .sides { padding-top: 10px; } }
#invitation { display: flex; flex-direction: column; gap: 16px; }
.quiet { color: var(--muted); font-size: .9em; }
.middle { text-align: center; }
ol { list-style: none; }
li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 14px; min-height: 52px; padding: 10px 0; border-top: 1px solid var(--line); }
li:last-child { border-bottom: 1px solid var(--line); }
.sealed { color: var(--muted); }
.when { font-size: .9em; }
button, .button { display: flex; align-items: center; justify-content: center; gap: 7px; width: 100%; min-height: 56px; padding: 10px 18px; border: 0; border-radius: 18px; background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; text-align: center; text-decoration: none; cursor: pointer; }
.quiet-button { display: flex; align-items: center; justify-content: center; min-height: 44px; font-weight: 600; text-align: center; text-decoration: none; }
.card { display: flex; flex-direction: column; gap: 12px; padding: 18px; border-radius: 24px; background: var(--card); }
.card p { color: var(--muted); font-size: .9em; }
label { font-weight: 600; }
input { width: 100%; min-width: 0; min-height: 52px; padding: 0 18px; border: 1px solid var(--muted); border-radius: 24px; background: var(--field); color: inherit; font: inherit; }
::placeholder { color: var(--muted); opacity: 1; }
.card #problem { color: var(--ink); font-weight: 600; }
a { color: var(--accent); }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
#guessed:focus { outline: none; }
.message { padding-top: 8px; color: var(--muted); }
.message button { margin-top: 20px; }
footer { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 24px; margin-top: 28px; font-size: .84em; }
footer a { display: flex; align-items: center; min-height: 44px; color: var(--muted); }
#status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-reduced-motion: no-preference) {
	.lid { transition: transform .9s cubic-bezier(.3, .9, .3, 1); }
	.dish { transition: opacity .4s .45s; }
	.food { transition: opacity .5s .4s; }
}`;

const logo =
	'<svg viewBox="0 0 1024 1024" aria-hidden="true"><rect width="1024" height="1024" fill="#F0B45F"/><g transform="translate(0 -52)"><path d="M512 540V350C450 278 350 250 240 262a24 24 0 0 0-22 24v254z" fill="#FFF1DA"/><path d="M512 540V350c62-72 162-100 272-88a24 24 0 0 1 22 24v254z" fill="#FFF"/><path d="M512 350v190" stroke="#E4D6BE" stroke-width="12"/><path d="M176 520h672a24 24 0 0 1 24 24c0 150-90 262-216 306v14a20 20 0 0 1-20 20H388a20 20 0 0 1-20-20v-14C242 806 152 694 152 544a24 24 0 0 1 24-24z" fill="#222B66"/></g></svg>';
const lid =
	'<svg class="dish" viewBox="30 14 240 170" aria-hidden="true"><g class="lid"><circle cx="150" cy="32" r="11" fill="#F0B45F"/><path d="M52 152a98 108 0 0 1 196 0z" fill="#F3F5FB"/><path d="M78 138a74 82 0 0 1 48-68" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/><path d="M212 152a98 108 0 0 0-44-106 98 108 0 0 1 80 106z" fill="#C9D0E2"/></g><rect x="30" y="150" width="240" height="14" rx="7" fill="#F0B45F"/><path d="M84 164h132l-14 12H98z" fill="#C98A2B"/></svg>';
const icon = (size: number, width: number, paths: string) =>
	`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const cutlery = icon(
	38,
	2.5,
	'<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2zm0 0v7"/>',
);
const pin = icon(
	21,
	2,
	'<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
);

const over = "The dinner may be over, or the plan may have changed. Ask whoever sent it to you.";

const invitation = `<p id="opening" class="message" hidden>Opening your invitation…</p>
<div id="invitation" hidden>
<div class="sides">
<div class="seat"><svg id="cup" width="92" height="92" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23.5" fill="var(--line)"/><rect x="34" y="19.5" width="13" height="9" rx="4.5" fill="var(--accent)"/><circle cx="24" cy="24" r="17" fill="var(--accent)"/><text id="number" x="24" y="30" text-anchor="middle" font-weight="700" font-size="17" fill="var(--on-accent)"></text></svg><div class="mark" id="mark" hidden>${cutlery}</div></div>
<div class="pair"><p>When<b id="day"></b><b id="time"></b></p><p><span id="meet-label"></span><b id="meet"></b></p></div>
</div>
<p id="left" class="quiet middle"></p>
<ol id="clues" aria-label="Clues"></ol>
<div class="middle"><p id="guessed" tabindex="-1" hidden><span id="guessed-label"></span><b id="guesses"></b></p><p id="guess-note" class="quiet" hidden></p></div>
<button type="button" id="make" hidden></button>
<form id="form" class="card" hidden>
<label for="text">Where do you think you’re going?</label>
<input id="text" maxlength="40" autocomplete="off" enterkeyhint="send" placeholder="A place, or a kind of food" aria-describedby="guess-hint">
<p id="guess-hint"></p>
<p id="problem" role="alert" hidden></p>
<button id="send"></button>
</form>
<a id="maps" class="button" rel="noreferrer" hidden>${pin}Open in Maps</a>
<a id="keep" class="quiet-button" href="${appStore}" rel="noreferrer" hidden>Keep tonight in TasteDiary</a>
<div id="app" class="card" hidden><b id="app-title"></b><p><span id="app-why"></span> Then open this link again.</p><a id="app-button" class="button" href="${appStore}" rel="noreferrer"></a></div>
</div>
<p id="gone" class="message" hidden>${over}</p>
<p id="broken" class="message" hidden>Open the whole link from the message it came in, or ask whoever sent it for a new one.</p>
<div id="trouble" class="message" hidden><p id="trouble-text"></p><button type="button" id="again">Try again</button></div>
<noscript><p class="message">This page needs JavaScript to open your invitation. Turn it on, then open the link again.</p></noscript>
<p id="status" role="status"></p>`;

const page = (nonce: string, isOn: boolean) => `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="dark light">
<title>Dinner is a secret</title>
<meta name="description" content="Open this to see your invitation.">
<meta property="og:title" content="Dinner is a secret">
<meta property="og:description" content="Open this to see your invitation.">
<meta property="og:site_name" content="TasteDiary">
<style nonce="${nonce}">
${look}
</style>
</head>
<body>
<header class="hero">
<svg class="rings" viewBox="0 0 764 764" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="1.5" aria-hidden="true"><circle cx="382" cy="382" r="381"/><circle cx="382" cy="382" r="319"/><circle cx="382" cy="382" r="247"/></svg>
${isOn ? foods : ""}
<div class="shade"></div>
<div class="in">
<p class="from">${logo}<span id="from">TasteDiary</span></p>
${lid}
<h1 id="title">${isOn ? "Dinner is a secret" : "This link doesn’t work now"}</h1>
<p id="where" hidden></p>
</div>
<svg class="rim" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="under" d="M0 0Q50 200 100 0V102H0Z"/><path class="edge" d="M0 0Q50 200 100 0"/></svg>
</header>
<main class="in">
${isOn ? invitation : `<p class="message">${over}</p>`}
<footer><a href="/help">Report a problem</a><a href="/privacy">Privacy</a></footer>
</main>
${isOn ? `<script nonce="${nonce}">${surpriseScript}</script>` : ""}
</body>
</html>
`;
