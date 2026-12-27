import { siteFiles } from "./site-files.ts";

// How the website looks and moves. The other pages of words have a look of their own, in web-page.ts.

/** The score cup sits on the rim at `--at`, from 0 at the left edge to 1 at the right. */
const at = (score: number) => 0.07 + ((score - 1) / 9) * 0.86;
const marks = Array.from({ length: 10 }, (_, index) => {
	const place = at(index + 1);
	const deep = 4 * place * (1 - place);
	return `.dial b:nth-of-type(${index + 1}) { left: ${(place * 100).toFixed(2)}%; top: calc(var(--dip) * ${deep.toFixed(3)} + 22px); }`;
}).join("\n");

const light =
	"color-scheme: light; --page: #fff; --hero: #3b4cc0; --navy: #171b27; --ink: #171c2b; --muted: #59627a; --mist: #f2f4f9; --line: #f2f4f9; --cup: #3b4cc0; --ring: #fff; --edge: #0f121c; --number: #3b4cc0; --sun: none; --moon: block;";
const dark =
	"color-scheme: dark; --page: #10131b; --hero: #1b2030; --navy: #1f2536; --ink: #f3f5fb; --muted: #a9b1c6; --mist: #1b2030; --line: #262c3e; --cup: #5b6ce0; --ring: #8b98f0; --edge: #343d54; --number: #f3f5fb; --sun: block; --moon: none;";

export const siteLook = `@font-face { font-family: Onest; font-weight: 100 900; font-display: swap; src: url(${siteFiles["onest.woff2"]}) format("woff2"); }
@font-face { font-family: "Onest until it loads"; src: local("Arial"); size-adjust: 105%; ascent-override: 92%; descent-override: 29%; line-gap-override: 0%; }
:root { ${light} }
@media (prefers-color-scheme: dark) { :root:not([data-look="light"]) { ${dark} } }
:root[data-look="dark"] { ${dark} }
:root { --blue: #3b4cc0; --amber: #f0b45f; --brown: #2a1a05; --dip: clamp(36px, 8vw, 120px); --side: clamp(20px, 5vw, 72px); --size: clamp(56px, 9vw, 116px); }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--page); color: var(--ink); font: 400 1.125rem/1.55 Onest, "Onest until it loads", system-ui, sans-serif; overflow-x: hidden; }
h1, h2, h3, p, ul, ol, dl, dd, figure { margin: 0; padding: 0; }
ul, ol { list-style: none; }
h1, h2 { font-weight: 800; letter-spacing: -.025em; line-height: 1.02; text-wrap: balance; }
h1 { font-size: clamp(2.75rem, 6.4vw, 5.75rem); }
h2 { font-size: clamp(2.125rem, 4.4vw, 3.75rem); }
h3 { font-size: 1.25rem; font-weight: 600; line-height: 1.3; }
a { color: inherit; text-underline-offset: .2em; }
:focus-visible { outline: 3px solid currentColor; outline-offset: 4px; border-radius: 6px; }
.in { max-width: 1240px; margin: 0 auto; padding: 0 var(--side); }
.lead { font-size: clamp(1.125rem, 1.6vw, 1.375rem); line-height: 1.5; max-width: 34em; }
.button { display: inline-block; padding: .8em 1.2em; border-radius: 18px; font-weight: 600; background: #fff; color: var(--blue); }
.store { display: flex; }
.store img { display: block; width: 197px; height: 66px; }
.more { display: inline-block; margin-top: 28px; padding: 6px 0; font-weight: 600; }
.phone { position: relative; width: min(320px, 78vw); overflow: hidden; border: 9px solid var(--edge); border-radius: 44px; background: var(--edge); }
.phone img { display: block; width: 100%; height: auto; border-radius: 35px; }

.hero { position: relative; overflow: hidden; background: var(--hero); color: #fff; }
.rings { stroke: var(--ring); position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.top { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 28px; padding-top: 22px; }
.brand { display: flex; align-items: center; gap: 12px; font-weight: 800; font-size: 1.25rem; letter-spacing: -.02em; text-decoration: none; }
.brand img { width: 40px; height: 40px; border-radius: 11px; }
.look { flex: none; width: 44px; height: 44px; padding: 11px; border: 0; border-radius: 50%; background: rgb(255 255 255 / .14); color: inherit; cursor: pointer; }
.look:not([hidden]) { display: block; }
.look svg { display: block; width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.amber .look { background: rgb(42 26 5 / .12); }
.look .sun { display: var(--sun); }
.look .moon { display: var(--moon); }
.top nav { margin-left: auto; display: flex; gap: 28px; font-weight: 600; font-size: 1rem; }
.top nav a { padding: 10px 0; text-decoration: none; }
.top nav a[aria-current] { text-decoration: underline; }
.pitch { position: relative; display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, .75fr); gap: clamp(24px, 5vw, 80px); align-items: start; padding-top: clamp(36px, 6vw, 84px); }
.pitch .words { padding-bottom: calc(var(--dip) + clamp(56px, 7vw, 110px)); }
.pitch .lead { margin: 26px 0 30px; }
.pitch .phone { justify-self: center; width: min(376px, 78vw); height: 0; min-height: 100%; border-bottom: 0; border-radius: 44px 44px 0 0; }
.pitch .phone img { min-height: 100%; object-fit: cover; object-position: top; border-radius: 35px 35px 0 0; }
.under, .lip { fill: var(--page); }
.under { position: absolute; left: 0; bottom: -1px; display: block; width: 100%; height: var(--dip); }

.dial { position: relative; z-index: 2; container-type: inline-size; height: calc(var(--dip) + 118px); margin-top: calc(var(--dip) * -1); touch-action: pan-y; cursor: grab; user-select: none; -webkit-user-select: none; --at: ${at(9).toFixed(4)}; }
.dial b { position: absolute; translate: -50% 0; font-weight: 600; font-size: clamp(1rem, 1.7vw, 1.375rem); color: var(--muted); }
.dial b:nth-of-type(9) { opacity: 0; }
${marks}
.cup { position: absolute; left: calc(var(--size) / -2); top: calc(var(--size) / -2); display: grid; place-items: center; width: var(--size); height: var(--size); border-radius: 50%; background: var(--page); transform: translate(calc(var(--at) * 100cqw), calc(var(--dip) * 4 * var(--at) * (1 - var(--at)))); }
.cup i { position: relative; display: grid; place-items: center; width: 78%; height: 78%; border-radius: 50%; background: var(--cup); color: #fff; font: 800 clamp(1.5rem, 3vw, 2.375rem)/1 Onest, "Onest until it loads", sans-serif; letter-spacing: -.03em; }
.cup i::after { content: ""; position: absolute; right: -9%; top: 39%; width: 22%; height: 22%; border-radius: 50%; background: var(--cup); }
.dial input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; pointer-events: none; }
.dial:has(:focus-visible) .cup { outline: 3px solid var(--number); }
.verdict { text-wrap: balance; min-height: 5em; padding: 0 var(--side); text-align: center; font-weight: 600; font-size: clamp(1.25rem, 2.2vw, 1.75rem); line-height: 1.3; }
.verdict span { display: block; font-weight: 400; font-size: 1.0625rem; color: var(--muted); }

.why { padding-top: clamp(36px, 5vw, 80px); padding-bottom: clamp(72px, 9vw, 130px); }
.why dl { margin-top: clamp(32px, 4vw, 56px); }
.why dl > div { display: grid; grid-template-columns: 1.15fr 1fr; gap: 12px 56px; align-items: baseline; padding: 26px 0; border-top: 2px solid var(--line); }
.why dt { font-weight: 600; font-size: clamp(1.375rem, 2.5vw, 2.125rem); line-height: 1.2; letter-spacing: -.015em; }
.why dd { max-width: 34em; color: var(--muted); }
.row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(36px, 7vw, 110px); align-items: center; padding-top: clamp(64px, 8vw, 110px); padding-bottom: clamp(64px, 8vw, 110px); }
.why:has(+ .row) { padding-bottom: clamp(28px, 5vw, 70px); }
.why + .row { padding-top: 0; }
.row .lead { margin-top: 22px; }
.row .store { margin-top: 30px; }
.row .phone, .film { justify-self: center; }
.ways { display: grid; gap: 20px; margin-top: 32px; }
.quiet .lead, .quiet .ways p, .taste .lead { color: var(--muted); }
.navy { position: relative; background: var(--navy); color: #f3f5fb; }
.navy .lead, .navy .ways p { color: #a9b1c6; }
.navy .phone { border-color: #343d54; background: #343d54; }
.navy .row { padding-bottom: calc(var(--dip) + clamp(56px, 7vw, 90px)); }
.missing { padding-top: clamp(56px, 8vw, 110px); padding-bottom: clamp(72px, 10vw, 140px); }
.missing .lead { margin: 22px 0 32px; }
a.button { text-decoration: none; }
.amber { position: relative; background: var(--amber); color: var(--brown); }
.amber .brand img { box-shadow: 0 0 0 3px #fff; }
.steps { counter-reset: step; display: grid; gap: 18px; margin-top: 32px; }
.steps li { counter-increment: step; display: grid; grid-template-columns: 44px 1fr; gap: 0 16px; }
.steps li::before { content: counter(step); display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; background: #fff; font-weight: 800; }
.quiet .steps li::before { background: var(--mist); color: var(--number); }
.quiet .steps p, .quiet .note { color: var(--muted); }
.note { margin-top: 20px; }
.steps h3 { padding-top: 8px; }
.steps p { grid-column: 2; }
.taste { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr); gap: clamp(24px, 3.5vw, 52px); align-items: center; padding-top: clamp(40px, 5vw, 70px); padding-bottom: clamp(80px, 10vw, 140px); }
.taste .lead { margin-top: 22px; }
.taste .phone { justify-self: center; width: 100%; max-width: 320px; }
.taste .phone:last-child { margin-top: 90px; }
.film video { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 35px; }
.film button { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; border-radius: 35px; background: none; cursor: pointer; }
.play svg { display: none; position: absolute; left: 50%; top: 50%; width: 76px; height: 76px; padding: 18px; border-radius: 50%; background: rgb(16 19 27 / .78); fill: #fff; translate: -50% -50%; }
.play.waits svg { display: block; }
.film button:focus-visible { outline: 4px solid var(--number); outline-offset: -8px; border-radius: 35px; }
.mist { background: var(--mist); }
.mist .in { padding-top: clamp(64px, 8vw, 110px); padding-bottom: clamp(64px, 8vw, 110px); }
.facts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 32px 48px; margin-top: 40px; }
.facts p { margin-top: 8px; color: var(--muted); }
.ask { max-width: 1044px; padding-top: clamp(64px, 8vw, 110px); padding-bottom: clamp(64px, 8vw, 110px); }
.ask h2 { margin-bottom: 28px; }
details { border-top: 2px solid var(--line); }
summary { padding: 20px 0; font-weight: 600; font-size: 1.25rem; line-height: 1.35; cursor: pointer; }
details p { max-width: 38em; padding: 0 0 24px; color: var(--muted); }
.end { position: relative; background: var(--blue); color: #fff; text-align: center; }
.end .big { padding: calc(var(--dip) + clamp(64px, 8vw, 110px)) var(--side) clamp(64px, 8vw, 100px); }
.end .store { justify-content: center; margin-top: 34px; }
.end h2 { max-width: 13em; margin: 0 auto; }
.lip { position: absolute; top: -1px; left: 0; width: 100%; height: var(--dip); }
footer { padding-top: 24px; padding-bottom: 32px; font-size: 1rem; }
footer nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 28px; }
footer a { padding: 10px 0; }

@media (max-width: 820px) {
	.top nav { display: none; }
	.pitch, .row, .taste, .facts { grid-template-columns: minmax(0, 1fr); }
	.pitch .words { padding-bottom: 0; }
	.pitch .phone { height: 360px; min-height: 0; }
	.taste .phone { width: min(320px, 78vw); }
	.taste .phone:last-child { margin-top: 0; }
	.why dl > div { grid-template-columns: 1fr; }
	.last-on-phones { order: 2; }
	.dial b { font-size: .9375rem; }
}
@media (prefers-reduced-motion: reduce) {
	* { transition: none !important; animation: none !important; scroll-behavior: auto !important; }
}`;

/** What the score cup says about each score, from 1 to 10. */
export const verdicts: Array<[string, string]> = [
	["Never again.", "At least you’ll remember not to."],
	["Not for you.", "One less place to wonder about."],
	["Not for you.", "One less place to wonder about."],
	["It was food.", "You’ll know next time someone suggests it."],
	["Fine.", "Worth a note about what let it down."],
	["Fine, with one good dish.", "TasteDiary remembers which one."],
	["Good.", "You’d say yes if someone asked."],
	["Really good.", "It’s near the top of your list."],
	["You’re going back.", "TasteDiary remembers what you had and when."],
	["The best one.", "Now you’ll never forget what it was called."],
];

/**
 * Before anything is drawn. The page looks as the phone does until someone chooses. Their choice stays
 * in their own browser, and nobody else hears of it. One that keeps nothing gives an error here.
 */
export const lookScript = `try { const look = localStorage.getItem("look"); if (look === "light" || look === "dark") document.documentElement.dataset.look = look; } catch {}`;

/**
 * The score cup slides to 9 when the home page opens, and follows a finger after that. The video is
 * fetched once someone is near it, plays while it can be seen, and stops when they tap it. Safari
 * refuses to start it in Low Power Mode until someone taps the page, so it then waits for a tap
 * anywhere, and shows a play button. For those who ask for less motion, nothing moves until they do
 * it themselves.
 */
export const siteScript = `const look = document.querySelector(".look"), page = document.documentElement;
const system = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => page.dataset.look ? page.dataset.look === "dark" : system.matches;
const say = () => look.setAttribute("aria-label", isDark() ? "Use light colours" : "Use dark colours");
say();
system.addEventListener("change", say);
look.hidden = false;
look.addEventListener("click", () => {
	const next = isDark() ? "light" : "dark";
	// The same as the phone again, so it follows the phone from here on.
	if ((next === "dark") === system.matches) delete page.dataset.look;
	else page.dataset.look = next;
	say();
	try {
		if (page.dataset.look) localStorage.setItem("look", next);
		else localStorage.removeItem("look");
	} catch {}
});
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const dial = document.getElementById("dial");
if (dial) {
	const verdicts = ${JSON.stringify(verdicts)};
	const input = dial.querySelector("input"), cup = dial.querySelector("i"), marks = dial.querySelectorAll("b");
	const [verdict, more] = document.getElementById("verdict").children;
	input.disabled = false;
	const move = (score) => {
		dial.style.setProperty("--at", .07 + (score - 1) / 9 * .86);
		cup.textContent = Math.round(score);
		marks.forEach((mark, index) => { mark.style.opacity = Math.min(1, Math.max(0, Math.abs(index + 1 - score) * 1.6 - .6)); });
	};
	let slide = 0;
	const choose = () => {
		cancelAnimationFrame(slide);
		move(+input.value);
		[verdict.textContent, more.textContent] = verdicts[input.value - 1];
	};
	// The slider is for the keyboard and for screen readers. In Safari a finger moves it only by its
	// own small handle, which nobody can see, so the whole rim follows the finger instead.
	input.addEventListener("input", choose);
	let held = false;
	const follow = (event) => {
		const { left, width } = dial.getBoundingClientRect();
		const score = 1 + ((event.clientX - left) / width - .07) / .86 * 9;
		input.value = score;
		choose();
		if (held) move(Math.min(10, Math.max(1, score)));
	};
	dial.addEventListener("pointerdown", (event) => {
		held = true;
		dial.setPointerCapture(event.pointerId);
		follow(event);
	});
	dial.addEventListener("pointermove", (event) => { if (held) follow(event); });
	for (const end of ["pointerup", "pointercancel"]) dial.addEventListener(end, () => {
		held = false;
		choose();
	});
	if (still || input.value !== "9") choose();
	else {
		const start = performance.now();
		const step = (now) => {
			const part = Math.min(1, Math.max(0, (now - start - 300) / 1300));
			move(1 + 8 * (1 - (1 - part) ** 3));
			if (part < 1) slide = requestAnimationFrame(step);
		};
		step(start);
	}
}
const film = document.querySelector("video");
if (film) {
	const button = film.nextElementSibling;
	button.hidden = false;
	let stopped = still, refused = false, isNear = false;
	const show = () => button.classList.toggle("waits", film.paused && (stopped || refused));
	show();
	const play = () => {
		film.src ||= film.dataset.src;
		film.play().then(() => { refused = false; }).catch(({ name }) => { refused = name === "NotAllowedError"; }).then(show);
	};
	addEventListener("touchend", ({ target }) => {
		if (refused && isNear && !stopped && !button.contains(target)) play();
	});
	const name = () => button.setAttribute("aria-label", film.paused ? "Play the video" : "Pause the video");
	film.addEventListener("play", name);
	film.addEventListener("pause", name);
	button.addEventListener("click", () => {
		stopped = !film.paused;
		if (stopped) film.pause();
		else play();
		show();
	});
	new IntersectionObserver(([one]) => {
		isNear = one.isIntersecting;
		if (!isNear) film.pause();
		else if (!stopped) play();
	}, { rootMargin: "200px" }).observe(film);
}`;
