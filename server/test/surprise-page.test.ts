import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { newKey } from "../src/keys.ts";
import { person, request, testEnv } from "./people.ts";

const dinner = {
	guest: "Ana",
	place: { name: "Noodle Yard", address: "14 Lantern Street, Manchester", kind: "Bakery" },
	on: "2027-02-13",
	at: "19:30",
	meet: "Piccadilly Gardens",
	clues: ["You’ll need both hands", "Don’t wear white", "It’s loud, in a good way"],
	extra: "",
};
const at = (time: string) => vi.setSystemTime(new Date(time));
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	at("2027-02-10T12:00:00Z");
	Object.assign(testEnv, { SURPRISES: "on" });
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const open = async () => {
	const response = await request("GET", "/surprise");
	return { response, html: await response.text() };
};
const withoutNonce = (html: string) => html.replaceAll(/nonce="[\w-]{43}"/g, "");

async function plan(more: object = {}, name = "Sam") {
	const sam = await person(name);
	await env.DB.prepare("UPDATE sessions SET last_used_at = 1800000000 WHERE person_id = ?")
		.bind(sam.id)
		.run();
	const response = await sam.call("POST", "/surprises", { ...dinner, ...more });
	return { sam, ...(await response.json<{ id: string; code: string }>()) };
}

/** As little of a browser's element as the page's script uses. It can't take HTML at all. */
class Part {
	textContent = "";
	value = "";
	href = "";
	className = "";
	hidden = false;
	children: Array<Part> = [];
	then: Record<string, (event: object) => void | Promise<void>> = {};
	focused = false;
	removeAttribute(_: "href") {
		this.href = "";
	}
	toggleAttribute(_: string, isOn: boolean) {
		this.hidden = isOn;
	}
	append(part: Part) {
		this.children.push(part);
	}
	replaceChildren(...parts: Array<Part>) {
		this.children = parts;
	}
	addEventListener(name: string, then: (event: object) => void | Promise<void>) {
		this.then[name] = then;
	}
	focus() {
		this.focused = true;
	}
	/** What it shows, with what is in it. */
	get words(): string {
		return [this.textContent, ...this.children.map(({ words }) => words)].filter(Boolean).join(" ");
	}
}

/** Runs the page's own script as a browser would, at this address, against the real routes. */
async function visit(hash: string, agent = "iPhone") {
	const { html } = await open();
	const parts = Object.fromEntries(
		[...html.matchAll(/<\w+[^>]*?\sid="([\w-]+)"[^>]*>/g)].map(([tag, id = ""]) => {
			const part = new Part();
			part.hidden = /\shidden[\s>]/.test(tag);
			return [id, part];
		}),
	);
	const classes = new Set<string>();
	const asked: Array<string> = [];
	let isOffline = false;
	const pending: Array<Promise<unknown>> = [];
	const location = { hash };
	const go: Record<string, () => void> = {};
	const document = {
		hidden: false,
		getElementById: (id: string) => parts[id],
		createElement: () => new Part(),
		addEventListener: (name: string, then: () => void) => {
			go[name] = then;
		},
		body: {
			offsetWidth: 0,
			classList: {
				remove: (name: string) => classes.delete(name),
				toggle: (name: string, isOn: boolean) => (isOn ? classes.add(name) : classes.delete(name)),
			},
		},
	};
	const fetch = (path: string, { method, body }: { method: string; body: string }) => {
		asked.push(path);
		const answer = isOffline
			? Promise.reject(new Error("offline"))
			: request(method, path, undefined, JSON.parse(body));
		pending.push(answer.catch(() => undefined));
		return answer;
	};
	// The page is our own, and only a browser would run this otherwise.
	// oxlint-disable-next-line typescript/no-unsafe-call
	new Function(
		"document",
		"location",
		"addEventListener",
		"fetch",
		"navigator",
		/<script[^>]*>([^]*)<\/script>/.exec(html)?.[1] ?? "",
	)(document, location, document.addEventListener, fetch, { userAgent: agent });
	const settle = async () => {
		for (let count = 0; count < 5; count += 1) {
			await Promise.all(pending);
			await new Promise((done) => {
				setTimeout(done, 0);
			});
		}
	};
	await settle();
	const part = (id: string) => {
		const found = parts[id];
		if (!found) {
			throw new Error(`The page has no ${id}`);
		}
		return found;
	};
	return {
		part,
		asked,
		classes,
		shows: () =>
			["opening", "invitation", "gone", "broken", "trouble"].filter((id) => !part(id).hidden),
		words: () =>
			Object.values(parts)
				.map(({ words, href }) => `${words} ${href}`)
				.join("\n"),
		offline: (isNow: boolean) => {
			isOffline = isNow;
		},
		/** Moves the clock on, and lets the page notice. */
		wait: async (time: string) => {
			at(time);
			await vi.advanceTimersByTimeAsync(1000);
			await settle();
		},
		guess: async (text: string) => {
			void part("make").then.click?.({});
			part("text").value = text;
			void part("form").then.submit?.({ preventDefault: () => undefined });
			await settle();
		},
		again: async () => {
			void part("again").then.click?.({});
			await settle();
		},
		go: async (next: string) => {
			location.hash = next;
			go.hashchange?.();
			await settle();
		},
	};
}

it("asks only our own server, and is found by no search", async () => {
	const { response, html } = await open();
	expect(response.status).toBe(200);
	const nonce = /<script nonce="([\w-]{43})">/.exec(html)?.[1];
	expect(response.headers.get("Content-Security-Policy")).toBe(
		`default-src 'none'; connect-src 'self'; script-src 'nonce-${nonce}'; font-src 'self'; ` +
			`style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
	);
	expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
	expect(response.headers.get("X-Robots-Tag")).toContain("noindex");
	expect(response.headers.get("Cache-Control")).toBe("no-store, no-transform");
	expect(response.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
	expect(response.headers.has("Set-Cookie")).toBe(false);
	expect(html).not.toMatch(/\ssrc=|<link|\sstyle=|\son\w+=|innerHTML|insertAdjacent|localStorage/);
	expect(html.match(/https:\/\/[^/"]+/g)).toEqual([
		"https://apps.apple.com",
		"https://apps.apple.com",
		"https://maps.apple.com",
		"https://www.google.com",
	]);
	expect((await open()).html).not.toContain(nonce);
});

it("says nothing of any dinner by itself, in a preview or to someone without JavaScript", async () => {
	const { html: before } = await open();
	const prepare = vi.spyOn(testEnv.DB, "prepare");
	const { html } = await open();
	expect(prepare.mock.calls).toEqual([["SELECT 1 FROM switched_off WHERE feature = ?"]]);
	expect(withoutNonce(html)).toBe(withoutNonce(before));
	const said = [...html.matchAll(/<title>([^<]*)|(?:description|og:\w+)" content="([^"]*)/g)];
	expect(said.map(([, title, content]) => title ?? content)).toEqual([
		"Dinner is a secret",
		"Open this to see your invitation.",
		"Dinner is a secret",
		"Open this to see your invitation.",
		"TasteDiary",
	]);
	expect(html).toMatch(/<noscript>.*needs JavaScript.*<\/noscript>/);
	expect(html).toContain('<a href="/help">Report a problem</a>');
});

it("keeps the lid on until dinner time, then shows the place by itself", async () => {
	const { code } = await plan();
	const page = await visit(`#${code}`);
	expect(page.shows()).toEqual(["invitation"]);
	expect(page.part("title").words).toBe("Ana, dinner is a secret");
	expect(page.part("from").words).toBe("From Sam, with TasteDiary");
	expect([page.part("day").words, page.part("time").words]).toEqual([
		"Sat 13 Feb",
		expect.stringMatching(/^7\.30pm/),
	]);
	expect([page.part("meet-label").words, page.part("meet").words]).toEqual([
		"Meet Sam at",
		"Piccadilly Gardens",
	]);
	expect([page.part("number").words, page.part("left").words]).toEqual(["3", "3 days to go"]);
	expect(page.part("clues").words).toBe(
		"You’ll need both hands Another clue Opens tomorrow Another clue Opens Friday",
	);

	for (const [time, left] of [
		["2027-02-12T21:00:00Z", "1 day to go"],
		["2027-02-13T09:00:00Z", "11 hours to go"],
		["2027-02-13T19:00:00Z", "30 minutes to go"],
		["2027-02-13T19:28:59Z", "1 minute to go"],
		["2027-02-13T19:29:58Z", "1 minute to go"],
	] as const) {
		await page.wait(time);
		expect([time, page.part("left").words]).toEqual([time, left]);
		for (const secret of ["Noodle", "Lantern", "Manchester", "Bakery"]) {
			expect(page.words()).not.toContain(secret);
		}
		expect(page.classes.has("open")).toBe(false);
		expect(page.part("food-Bakery").hidden).toBe(true);
	}

	await page.wait("2027-02-13T19:30:00Z");
	expect(page.classes.has("open")).toBe(true);
	expect(page.part("title").words).toBe("It’s Noodle Yard");
	expect(page.part("where").words).toBe("14 Lantern Street, Manchester");
	expect(page.part("left").words).toBe("Your table is ready");
	expect(page.part("status").words).toContain("It’s Noodle Yard");
	expect(page.part("food-Bakery").hidden).toBe(false);
	expect(page.part("clues").hidden).toBe(true);
	expect([page.part("maps").hidden, page.part("maps").href]).toEqual([
		false,
		"https://maps.apple.com/?q=Noodle%20Yard%2C%2014%20Lantern%20Street%2C%20Manchester",
	]);
	await page.wait("2027-02-20T19:30:01Z");
	expect(page.shows()).toEqual(["gone"]);
	expect(page.words()).not.toContain("Noodle");
});

it("has a drawing for each kind of place, and shows the one for the exact kind", async () => {
	const { html } = await open();
	const drawn = [...html.matchAll(/ id="food-([\w-]+)" hidden>/g)].map(([, name]) => name);
	expect(drawn.toSorted()).toEqual([
		"Bakery",
		"Coffee",
		"Drinks",
		"Pub-or-bar",
		"Restaurant",
		"Sweets-and-desserts",
		"Takeaway",
	]);
	for (const [kind, exactKind, shown] of [
		["Bakery", "Sweets and desserts", "Sweets-and-desserts"],
		["Coffee", "Drinks", "Drinks"],
		["Bakery", "Bakery", "Bakery"],
		["Pub or bar", "Drinks", "Pub-or-bar"],
	]) {
		at("2027-02-10T12:00:00Z");
		const { code } = await plan({ place: { name: "Sample Sweets", kind, exactKind } });
		at("2027-02-13T19:30:00Z");
		const page = await visit(`#${code}`);
		expect(drawn.filter((name) => !page.part(`food-${name}`).hidden)).toEqual([shown]);
	}
});

it("asks again only when something opens", async () => {
	const { code } = await plan();
	const page = await visit(`#${code}`);
	await page.wait("2027-02-10T13:00:00Z");
	await page.wait("2027-02-11T08:59:50Z");
	expect(page.asked).toHaveLength(1);
	await page.wait("2027-02-11T09:00:00Z");
	expect(page.asked).toHaveLength(2);
	expect(page.part("clues").words).toContain("Don’t wear white");
	expect(page.part("status").words).toBe("A new clue is open.");
});

it("sends a guess, and offers another when the next clue opens", async () => {
	const { code } = await plan();
	const page = await visit(`#${code}`);
	expect(page.part("app").hidden).toBe(true);
	await page.guess("  ");
	expect(page.asked).toHaveLength(1);
	expect(page.part("text").focused).toBe(true);
	await page.guess("<b>Pizza</b>");
	expect(page.part("guesses").words).toBe("<b>Pizza</b>");
	expect(page.part("guess-note").words).toBe(
		"Sam can see it. Guess again when the next clue opens.",
	);
	expect([page.part("form").hidden, page.part("make").hidden]).toEqual([true, true]);
	expect(page.part("guessed").focused).toBe(true);
	expect(page.part("app").hidden).toBe(false);
	await page.wait("2027-02-11T09:00:00Z");
	expect([page.part("make").hidden, page.part("make").words]).toEqual([false, "Guess again"]);
});

const breakDatabase = () => {
	const broken = vi.spyOn(testEnv.DB, "prepare").mockImplementation(() => {
		throw new Error("busy");
	});
	return () => broken.mockRestore();
};

it("keeps asking when the database fails at dinner time, and shows the place once it answers", async () => {
	const { code } = await plan();
	const page = await visit(`#${code}`);
	const mend = breakDatabase();
	await page.wait("2027-02-13T19:30:00Z");
	await page.wait("2027-02-13T19:30:30Z");
	expect(page.asked).toHaveLength(3);
	// What was there stays, with the lid on.
	expect(page.shows()).toEqual(["invitation"]);
	expect(page.part("title").words).toBe("Ana, dinner is a secret");
	mend();
	await page.wait("2027-02-13T19:32:00Z");
	expect(page.part("title").words).toBe("It’s Noodle Yard");
});

it("opens while the database fails, and offers to try again", async () => {
	const { code } = await plan();
	const mend = breakDatabase();
	const page = await visit(`#${code}`);
	expect(page.shows()).toEqual(["trouble"]);
	mend();
	await page.again();
	expect(page.shows()).toEqual(["invitation"]);
});

it("offers the app after a guess and after the lid comes off, and says how the guesses get there", async () => {
	const { html } = await open();
	const app = "https://apps.apple.com/gb/app/id6851257019";
	expect(html.match(/<a [^>]*apps\.apple[^>]*>/g)).toEqual([
		expect.stringContaining(`id="keep" class="quiet-button" href="${app}"`),
		expect.stringContaining(`id="app-button" class="button" href="${app}"`),
	]);
	expect(html).toContain("Keep tonight in TasteDiary</a>");
	expect(html).toContain("Then open this link again.");
	expect(html).not.toMatch(/coming soon/i);

	const offer = (page: Awaited<ReturnType<typeof visit>>) => [
		page.part("app").hidden,
		...["app-title", "app-why", "app-button"].map((id) => page.part(id).words),
	];
	const withExtra = await visit(`#${(await plan({ extra: "The broth takes two days" })).code}`);
	await withExtra.guess("Pizza");
	expect(offer(withExtra)).toEqual([
		false,
		"There’s one more clue in the app",
		"TasteDiary is free, and your guesses come with you.",
		"Get the extra clue",
	]);
	const page = await visit(`#${(await plan()).code}`);
	await page.guess("Pizza");
	const why = "TasteDiary can tell you. It’s free, and your guesses come with you.";
	expect(offer(page)).toEqual([
		false,
		"Want the next clue as soon as it opens?",
		why,
		"Get alerts in the app",
	]);
	await page.wait("2027-02-12T09:00:00Z");
	expect(offer(page)).toEqual([
		false,
		"Want to know the moment the lid lifts?",
		why,
		"Get alerts in the app",
	]);
	expect(page.part("keep").hidden).toBe(true);
	await page.wait("2027-02-13T19:30:00Z");
	expect([page.part("app").hidden, page.part("keep").hidden]).toEqual([true, false]);
});

it("keeps what was typed when a guess can't be sent", async () => {
	const { code } = await plan();
	const page = await visit(`#${code}`);
	page.offline(true);
	await page.guess("Pizza");
	expect(page.part("problem").words).toContain("wasn’t sent");
	expect([page.part("form").hidden, page.part("text").value]).toEqual([false, "Pizza"]);
	page.offline(false);
	await page.guess("Pizza");
	expect(page.part("guesses").words).toBe("Pizza");
});

it("shows the guess that somebody else with the link sent first", async () => {
	const { code } = await plan();
	const [one, other] = [await visit(`#${code}`), await visit(`#${code}`)];
	await one.guess("Pizza");
	await other.guess("Curry");
	expect(other.part("guesses").words).toBe("Pizza");
	expect(other.part("form").hidden).toBe(true);
	expect(other.part("status").words).toContain("already");
});

it("has a kind page for a link that is incomplete, over or can't be opened just now", async () => {
	const { sam, id, code } = await plan();
	for (const hash of ["", "#", "#abc", `#${code}x`, `#${code.slice(1)}&`]) {
		const page = await visit(hash);
		expect(page.shows()).toEqual(["broken"]);
		expect(page.asked).toEqual([]);
	}
	const page = await visit(`#${newKey()}`);
	expect(page.shows()).toEqual(["gone"]);
	expect(page.part("title").words).toBe("This link doesn’t work now");
	page.offline(true);
	await page.go(`#${code}`);
	expect(page.shows()).toEqual(["trouble"]);
	page.offline(false);
	await page.again();
	expect(page.shows()).toEqual(["invitation"]);
	await sam.call("DELETE", `/surprises/${id}`);
	await page.go("");
	await page.go(`#${code}`);
	expect(page.shows()).toEqual(["gone"]);
	expect(page.words()).not.toContain("Ana");
});

it("opens Google Maps where there is no Apple Maps, and copes with a place that is only a name", async () => {
	const { code } = await plan({
		place: { name: "Nan’s", position: { longitude: -2.2, latitude: 53.4 } },
	});
	at("2027-02-13T19:30:00Z");
	expect((await visit(`#${code}`)).part("maps").href).toBe(
		"https://maps.apple.com/?q=Nan%E2%80%99s&ll=53.4,-2.2",
	);
	const page = await visit(`#${code}`, "Android");
	expect(page.part("maps").href).toBe("https://www.google.com/maps/search/?api=1&query=53.4,-2.2");
	expect(page.part("where").hidden).toBe(true);
	expect(page.part("food-Restaurant").hidden).toBe(false);
});

it.each([
	["in the settings", () => Object.assign(testEnv, { SURPRISES: "off" })],
	[
		"on the page for reports",
		async () => env.DB.prepare("INSERT INTO switched_off (feature) VALUES ('surprises')").run(),
	],
])("is only the kind page while surprises are off %s, and runs nothing", async (_, switchOff) => {
	await switchOff();
	const { response, html } = await open();
	await env.DB.prepare("DELETE FROM switched_off").run();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Security-Policy")).not.toMatch(/script-src|connect-src/);
	expect(html).toContain("This link doesn’t work now");
	expect(html).not.toMatch(/<script|id="food|<form/);
});
