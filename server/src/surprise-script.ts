import { kindsDrawn } from "./surprise-drawings.ts";

// What the guest's page does, in the browser. It reads the code after the # and asks our own server
// what the guest may know now. Everything that people wrote goes in as text, never as HTML. The parts
// of the page are in surprise-page.ts, and only shown or hidden here, so that a guess someone is typing
// stays when a clue opens.

export const surpriseScript = String.raw`
const $ = (id) => document.getElementById(id);
const show = (id, isShown) => { $(id).toggleAttribute("hidden", !isShown); };
const say = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
const kinds = ${JSON.stringify(kindsDrawn)};
const minute = 60000, day = 86400000;

const inUK = (time, how) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", ...how }).format(time);
/** The day in the UK, as a count, so that two can be compared. */
const dayOf = (time) => {
	const [date, month, year] = inUK(time, { day: "2-digit", month: "2-digit", year: "numeric" }).split("/");
	return Date.UTC(year, month - 1, date) / day;
};
const shortDay = (time) => inUK(time, { weekday: "short" }) + " " + inUK(time, { day: "numeric" }) + " " + inUK(time, { month: "short" });
/** "19:30" as "7.30pm". */
const clock = (at) => {
	const [hour, minutes] = at.split(":");
	return (hour % 12 || 12) + (minutes === "00" ? "" : "." + minutes) + (hour < 12 ? "am" : "pm");
};
const clockOf = (time, how) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", ...how }).format(time);
const plural = (number, word) => number + " " + word + (number === 1 ? "" : "s") + " to go";

let code = "", invitation, ahead = 0, asked = 0, wait = 5000, timer = 0, round = 0;
/** By the server's clock, because a phone's own can be wrong. */
const now = () => Date.now() + ahead;

const ask = async (path, body) => {
	const response = await fetch(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		credentials: "omit",
	});
	const date = Date.parse(response.headers.get("Date") || "");
	// It leaves out the part of a second that has passed.
	if (date && Math.abs(date - Date.now()) > 2000) ahead = date - Date.now();
	else if (date) ahead = 0;
	return response;
};

/** One of: opening, invitation, gone, broken, trouble. */
const only = (part) => {
	for (const one of ["opening", "invitation", "gone", "broken", "trouble"]) show(one, one === part);
	if (part !== "invitation") {
		document.body.classList.remove("open");
		say("from", "TasteDiary");
		say("where", "");
		show("where", false);
		say("title", part === "gone" ? "This link doesn’t work now" : part === "broken" ? "Part of this link is missing" : "Dinner is a secret");
	}
	if (part === "gone" || part === "broken" || part === "trouble") say("status", $("title").textContent + ". " + $(part).textContent.trim());
};

const look = async () => {
	const mine = round;
	asked = Date.now();
	let response, answer;
	try {
		response = await ask("/surprises/look", { code });
		if (response.ok) answer = await response.json();
	} catch {}
	if (mine !== round) return;
	if (answer) {
		wait = 5000;
		take(answer);
	} else if (response && response.status === 404) {
		stop();
		// Nothing of a dinner that is over stays behind on the page.
		for (const id of ["meet", "guesses", "left", "guess-hint", "send"]) say(id, "");
		$("clues").replaceChildren();
		$("maps").removeAttribute("href");
		only("gone");
	} else {
		// What is on the page stays, and the clock asks again.
		wait = Math.min(wait * 2, minute);
		if (!invitation) {
			say("trouble-text", response && response.status === 429 ? "That was a lot of tries. Wait a minute, then try again." : "We couldn’t open your invitation. Check your connection, then try again.");
			only("trouble");
		}
	}
};

const take = (answer) => {
	const before = invitation;
	invitation = answer;
	draw();
	if (answer.place && !(before && before.place)) say("status", "The lid is off. " + $("title").textContent + ". " + (answer.place.address || ""));
	else if (before && open(answer) > open(before)) say("status", "A new clue is open.");
	clearInterval(timer);
	timer = setInterval(tick, 1000);
};
const open = ({ clues }) => clues.filter((clue) => clue.text !== undefined).length;

const row = (words, more, isSealed) => {
	const item = document.createElement("li");
	const first = document.createElement("span");
	first.textContent = words;
	item.append(first);
	if (isSealed) item.className = "sealed";
	if (more) {
		const second = document.createElement("span");
		second.className = "when";
		second.textContent = more;
		item.append(second);
	}
	return item;
};
const opens = (time) => {
	const days = dayOf(time) - dayOf(now());
	return "Opens " + (days < 1 ? "at " + clock(clockOf(time, { timeZone: "Europe/London" })) : days === 1 ? "tomorrow" : days < 7 ? inUK(time, { weekday: "long" }) : shortDay(time));
};

const draw = () => {
	const { guest, from, at, meet, clues, hasExtra, guesses, mayGuess, place } = invitation;
	const starts = Date.parse(invitation.startsAt);
	const isOpen = Boolean(place);
	const they = from || "They";
	say("from", "From " + (from || "a friend") + ", with TasteDiary");
	say("title", isOpen ? "It’s " + place.name : guest + ", dinner is a secret");
	say("where", isOpen && place.address || "");
	show("where", isOpen && Boolean(place.address));
	say("day", shortDay(starts));
	say("time", clock(at) + (clockOf(starts) === at ? "" : " UK time"));
	say("meet-label", from ? "Meet " + from + " at" : "Meet at");
	say("meet", meet);
	show("cup", !isOpen);
	show("mark", isOpen);
	show("clues", !isOpen);
	show("maps", isOpen);
	$("clues").replaceChildren(
		...clues.map((clue) => clue.text === undefined ? row("Another clue", opens(Date.parse(clue.opensAt)), true) : row(clue.text)),
		...(hasExtra ? [row("Extra clue", "Only in the app", true)] : []),
	);
	show("guessed", guesses.length > 0);
	say("guessed-label", isOpen ? "You guessed: " : guesses.length > 1 ? "Your guesses: " : "Your guess: ");
	say("guesses", guesses.map(({ text }) => text).join(", "));
	const days = dayOf(starts) - dayOf(now());
	const more = clues.some((clue) => clue.text === undefined);
	show("guess-note", guesses.length > 0 && !isOpen);
	say("guess-note", they + " can see it. " + (mayGuess ? "" : more ? "Guess again when the next clue opens." : "Find out " + (days < 1 ? "today" : days === 1 ? "tomorrow" : "on " + inUK(starts, { weekday: "long" })) + "."));
	if (!mayGuess) show("form", false);
	show("make", mayGuess && $("form").hidden);
	say("make", guesses.length > 0 ? "Guess again" : "Make a guess");
	say("send", from ? "Send my guess to " + from : "Send my guess");
	say("guess-hint", they + " will see it, and so will anyone with this link. You can’t change it later.");
	show("keep", isOpen);
	show("app", !isOpen && guesses.length > 0);
	say("app-title", hasExtra ? "There’s one more clue in the app" : more ? "Want the next clue as soon as it opens?" : "Want to know the moment the lid lifts?");
	say("app-why", hasExtra ? "TasteDiary is free, and your guesses come with you." : "TasteDiary can tell you. It’s free, and your guesses come with you.");
	say("app-button", hasExtra ? "Get the extra clue" : "Get alerts in the app");
	if (isOpen) {
		const kind = (place.exactKind || place.kind || "").replaceAll(" ", "-");
		for (const one of kinds) show("food-" + one, one === (kinds.includes(kind) ? kind : kinds[0]));
		$("maps").href = mapsLink(place);
	}
	only("invitation");
	// Laid out first with the lid on, or what is under it would be there at once.
	void document.body.offsetWidth;
	document.body.classList.toggle("open", isOpen);
	count();
};

const mapsLink = ({ name, address, position }) => {
	const words = encodeURIComponent(address ? name + ", " + address : name);
	const pin = position && position.latitude + "," + position.longitude;
	return /iPhone|iPad|Macintosh/.test(navigator.userAgent)
		? "https://maps.apple.com/?q=" + words + (pin ? (address ? "&sll=" : "&ll=") + pin : "")
		: "https://www.google.com/maps/search/?api=1&query=" + (address || !pin ? words : pin);
};

const count = () => {
	const starts = Date.parse(invitation.startsAt), left = starts - now(), days = dayOf(starts) - dayOf(now());
	if (invitation.place) {
		say("left", "Your table is ready");
		return show("left", days === 0);
	}
	const minutes = Math.max(0, Math.ceil(left / minute)), hours = Math.round(minutes / 60);
	show("left", true);
	say("number", String(days > 0 ? days : minutes < 90 ? minutes : hours));
	say("left", days > 0 ? plural(days, "day") : minutes === 0 ? "The lid is coming off" : minutes < 90 ? plural(minutes, "minute") : plural(hours, "hour"));
};

/** Asks again when a clue opens and when dinner starts, but never in a hurry. */
const tick = () => {
	const next = invitation.place ? Date.parse(invitation.ends) : Math.min(Date.parse(invitation.startsAt), ...invitation.clues.map((clue) => clue.opensAt ? Date.parse(clue.opensAt) : Infinity));
	count();
	if (now() >= next && Date.now() - asked >= wait) look();
};
const stop = () => {
	clearInterval(timer);
	invitation = undefined;
};

const start = () => {
	round += 1;
	stop();
	$("text").value = "";
	show("form", false);
	show("problem", false);
	code = location.hash.slice(1);
	if (!/^[A-Za-z0-9_-]{43}$/.test(code)) return only("broken");
	only("opening");
	look();
};

$("again").addEventListener("click", start);
$("make").addEventListener("click", () => {
	show("form", true);
	show("make", false);
	$("text").focus();
});
let isSending = false;
$("form").addEventListener("submit", async (event) => {
	event.preventDefault();
	const text = $("text").value.trim(), mine = round;
	if (!text) return $("text").focus();
	if (isSending) return;
	isSending = true;
	show("problem", false);
	let response, answer;
	try {
		response = await ask("/surprises/guess", { code, text });
		if (response.ok) answer = await response.json();
	} catch {}
	isSending = false;
	if (mine !== round) return;
	if (answer) {
		$("text").value = "";
		show("form", false);
		take(answer);
		$("guessed").focus();
	} else if (response && (response.status === 404 || response.status === 409)) {
		// Someone else with the link was first, or the plan has changed.
		show("form", false);
		await look();
		if (response.status === 409 && invitation && !invitation.place) say("status", "There’s a guess for this clue already.");
	} else {
		say("problem", response && response.status === 429 ? "That was a lot of tries. Wait a minute, then send it again." : "Your guess wasn’t sent. Check your connection, then try again.");
		show("problem", true);
	}
});
addEventListener("hashchange", start);
// The plan may have changed while the page was in the background.
document.addEventListener("visibilitychange", () => {
	if (!document.hidden && invitation && Date.now() - asked > minute) look();
});
start();
`;
