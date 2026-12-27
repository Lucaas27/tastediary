import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { siteFiles } from "../src/site-files.ts";
import { request } from "./people.ts";

afterEach(() => vi.restoreAllMocks());

const own = "https://tastediary.app";
const test = "https://tastediary-staging.lucasggomees.workers.dev";
const paths = ["/", "/where-should-i-eat", "/surprise-dinner"];

const read = async (path: string, from = own) => (await request("GET", from + path)).text();
const titleOf = (html: string) => /<title>([^<]+)<\/title>/.exec(html)?.[1] ?? "";
const descriptionOf = (html: string) =>
	/<meta name="description" content="([^"]+)">/.exec(html)?.[1] ?? "";

it.each(paths)("tells people and search engines what %s is", async (path) => {
	const response = await request("GET", own + path);
	const html = await response.text();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
	expect(response.headers.get("X-Robots-Tag")).toBeNull();
	expect(html).not.toContain("noindex");
	expect(html.match(/<h1/g)).toHaveLength(1);
	expect(html.match(/<main/g)).toHaveLength(1);
	expect(html).toContain(`<link rel="canonical" href="${own}${path}">`);
	expect(html).toContain(`<meta property="og:url" content="${own}${path}">`);
	expect(html).toContain(`<meta property="og:image" content="${own}${siteFiles["share.jpg"]}">`);
	expect(titleOf(html).length).toBeLessThanOrEqual(60);
	expect(descriptionOf(html).length).toBeGreaterThanOrEqual(70);
	expect(descriptionOf(html).length).toBeLessThanOrEqual(155);
	const badge = `<a href="https://apps.apple.com/gb/app/id6851257019"><img src="${siteFiles["app-store.svg"]}" width="197" height="66" alt="Download on the App Store"></a>`;
	expect(html.split(badge)).toHaveLength(3);
	expect(html).not.toContain("<small>");
	expect(html).not.toMatch(/coming soon|android/i);
});

it.each(paths)("runs only its own script on %s, and asks no other company", async (path) => {
	const response = await request("GET", own + path);
	const html = await response.text();
	const nonce = /<style nonce="([\w-]{43})">/.exec(html)?.[1];
	expect(response.headers.get("Content-Security-Policy")).toBe(
		"default-src 'none'; img-src 'self'; media-src 'self'; font-src 'self'; connect-src 'self'; " +
			`style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; ` +
			"base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	);
	expect(response.headers.get("Cache-Control")).toBe("no-cache, no-transform");
	expect(response.headers.get("Set-Cookie")).toBeNull();
	// A style or a script in an attribute would be ignored, because only those with the nonce count.
	expect(html).not.toMatch(/\sstyle=|\son\w+=/);
	expect(html).not.toMatch(
		/https?:\/\/(?!tastediary\.app|apps\.apple\.com\/gb\/app\/id6851257019"|schema\.org|www\.w3\.org)/,
	);
	expect(html).not.toContain("innerHTML");
	expect(html).not.toContain("undefined");
});

it.each(paths)(
	"loads only the first picture of %s at once, and says what each shows",
	async (path) => {
		const html = await read(path);
		const pictures = html.match(/<img[^>]*srcset[^>]*>/g) ?? [];
		expect(pictures.length).toBeGreaterThan(0);
		pictures.forEach((picture, index) => {
			expect(picture).toMatch(/alt="[^"]+"/);
			expect(picture).toMatch(/width="\d+" height="\d+"/);
			expect(picture.includes('fetchpriority="high"')).toBe(index === 0);
			expect(picture.includes('loading="lazy"')).toBe(index > 0);
		});
		// The video waits until someone is near it.
		expect(html).not.toMatch(/<video[^>]*\s(?:src|poster|autoplay)\b/);
	},
);

it.each(paths)("only names files that exist on %s", async (path) => {
	const named = (await read(path)).match(/\/site\/[\w./-]+/g) ?? [];
	expect(
		named.filter((file) => !(Object.values(siteFiles) as Array<string>).includes(file)),
	).toEqual([]);
});

it.each(paths)("leads from %s to the other pages", async (path) => {
	const html = await read(path);
	for (const other of [...paths, "/help", "/privacy", "/terms"]) {
		expect(html).toContain(`href="${other}"`);
	}
});

it("describes each page in its own words", async () => {
	const pages = await Promise.all(paths.map((path) => read(path)));
	expect(new Set(pages.map(titleOf)).size).toBe(paths.length);
	expect(new Set(pages.map(descriptionOf)).size).toBe(paths.length);
});

it.each(paths)("keeps %s out of searches everywhere but on our own address", async (path) => {
	const response = await request("GET", test + path);
	expect(response.status).toBe(200);
	expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
	expect(await response.text()).toContain(`<link rel="canonical" href="${own}${path}">`);
});

it("keeps what a link adds to the address out of the canonical one", async () => {
	expect(await read("/?fbclid=x")).toContain(`<link rel="canonical" href="${own}/">`);
});

it.each(["/where-should-i-eat", "/surprise-dinner"])("forgives a slash after %s", async (path) => {
	const response = await request("GET", `${own}${path}/`);
	expect(response.status).toBe(301);
	expect(response.headers.get("Location")).toBe(path);
});

it("lists the pages for search engines", async () => {
	const robots = await request("GET", `${own}/robots.txt`);
	expect(robots.headers.get("Content-Type")).toMatch(/^text\/plain/);
	expect(await robots.text()).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${own}/sitemap.xml\n`);
	const sitemap = await request("GET", `${own}/sitemap.xml`);
	expect(sitemap.headers.get("Content-Type")).toMatch(/^application\/xml/);
	const listed = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, at]) => at);
	expect(listed).toEqual(paths.map((path) => own + path));
});

it("tells search engines the name and the logo", async () => {
	const data = /<script type="application\/ld\+json">(.+?)<\/script>/s.exec(await read("/"))?.[1];
	expect(JSON.parse(data ?? "")).toEqual({
		"@context": "https://schema.org",
		"@graph": [
			{ "@type": "WebSite", name: "TasteDiary", url: `${own}/` },
			{
				"@type": "Organization",
				name: "TasteDiary",
				url: `${own}/`,
				logo: own + siteFiles["icon-512.png"],
			},
		],
	});
});

it.each(paths)("keeps %s under 20 KB on its way", async (path) => {
	const squeezed = new Response(await read(path)).body?.pipeThrough(new CompressionStream("gzip"));
	expect((await new Response(squeezed).arrayBuffer()).byteLength).toBeLessThan(20_000);
});

it("is whole without its script, and still for those who ask for less motion", async () => {
	const html = (await read("/")).replaceAll(/<script nonce.*?<\/script>/gs, "");
	expect(html).toContain("You’re going back.");
	expect(html).toContain("@media (prefers-reduced-motion: reduce)");
	expect(html).toContain("font-display: swap");
});

/** As a browser asks when someone opens an address. */
const browse = (url: string, method = "GET") =>
	request(method, url, undefined, undefined, {
		Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
	});

it.each(["/surprise-diner", "/index.html", "/Surprise-Dinner"])(
	"shows a page to someone who opens %s, which isn't there",
	async (path) => {
		const response = await browse(own + path);
		const html = await response.text();
		expect(response.status).toBe(404);
		expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
		expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
		expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
		expect(html).toContain("<h1>This page isn’t here</h1>");
		expect(html).toContain('href="/"');
		expect(html).not.toContain('rel="canonical"');
		// What someone typed is never put in the page.
		expect(html).not.toContain(path);
	},
);

it("still answers the app in its own way about what isn't there", async () => {
	for (const response of [
		await request("GET", `${own}/surprise-diner`),
		await request("GET", `${own}/surprise-diner`, undefined, undefined, { Accept: "*/*" }),
		await browse(`${own}/surprise-diner`, "POST"),
	]) {
		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ error: "not_found" });
	}
});

it.each(["/robots.txt", "/sitemap.xml", siteFiles["film/voice.mp4"]])(
	"limits how often one address asks for %s",
	async (path) => {
		const limit = vi.spyOn(env.PAGE_LIMIT, "limit");
		expect((await request("GET", own + path)).status).toBe(200);
		limit.mockResolvedValue({ success: false });
		expect((await request("GET", own + path)).status).toBe(429);
	},
);

it("says on the home page that the diary answers questions", async () => {
	const html = await read("/");
	expect(html).toContain("<h2>Ask your diary</h2>");
	expect(html).toContain(siteFiles["ask-720.webp"]);
});

it("offers nothing to press that only works with its script", async () => {
	const html = await read("/");
	expect(html).toMatch(/<input type="range"[^>]* disabled/);
	expect(html).toMatch(/<button type="button"[^>]* hidden/);
	expect(html).toContain("input.disabled = false");
	expect(html).toContain("button.hidden = false");
});

const vp8x = 1_448_097_880;
/** The width and height that a WebP file says it has. */
const sizeOf = (file: DataView) => {
	const kind = file.getUint32(12);
	if (kind === vp8x) {
		const at = (from: number) => (file.getUint16(from, true) | (file.getUint8(from + 2) << 16)) + 1;
		return [at(24), at(27)];
	}
	return [file.getUint16(26, true) & 16_383, file.getUint16(28, true) & 16_383];
};

it.each(paths)("says the true size of each picture on %s, so that nothing jumps", async (path) => {
	const pictures = (await read(path)).matchAll(
		/<img src="([^"]+)" srcset[^>]*? width="(\d+)" height="(\d+)"/g,
	);
	for (const [, file = "", width, height] of pictures) {
		const answer = await env.ASSETS.fetch(own + file);
		const size = sizeOf(new DataView(await answer.arrayBuffer()));
		expect([file, ...size]).toEqual([file, Number(width), Number(height)]);
	}
});

it.each(["/", "/where-should-i-eat", "/surprise-dinner", "/surprise-diner"])(
	"looks on %s as the phone does, until someone chooses",
	async (path) => {
		const html = await (await browse(own + path)).text();
		expect(html).toContain('<html lang="en-GB">');
		expect(html).toContain('<meta name="color-scheme" content="light dark">');
		expect(html).toMatch(/^:root \{ color-scheme: light;/m);
		// Works without the script too.
		expect(html).toMatch(
			/@media \(prefers-color-scheme: dark\) \{ :root:not\(\[data-look="light"\]\) \{ color-scheme: dark;/,
		);
		expect(html).toMatch(/^:root\[data-look="dark"\] \{ color-scheme: dark;/m);
		expect(html).toMatch(/<button type="button" class="look" aria-label="[^"]+" hidden>/);
		// Before anything is drawn, or the page would flash in the other look first.
		const head = html.slice(0, html.indexOf("</head>"));
		expect(head).toContain('localStorage.getItem("look")');
	},
);

it("shows a play button when a phone refuses to start the video", async () => {
	const html = await read("/");
	// Safari does that in Low Power Mode until someone taps the page.
	expect(html).toMatch(/<button type="button" class="play" [^>]*hidden><svg/);
	expect(html).toContain('refused = name === "NotAllowedError"');
});
