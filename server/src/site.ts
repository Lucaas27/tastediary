import { Hono } from "hono";
import { newKey } from "./keys.ts";
import { notTooManyPages } from "./not-too-often.ts";
import { isOurOwn } from "./own-address.ts";
import { headersOfSite, home, sitePage } from "./site-page.ts";
import { sitePages } from "./site-words.ts";

// The website, for people who don't have the app yet. Its pictures, font and video are in
// public/site. See docs/adr/2026-12-27-the-website-comes-from-the-same-server.md.

export const site = new Hono<{ Bindings: Cloudflare.Env }>();

for (const page of sitePages) {
	site.use(page.path, notTooManyPages);
	site.get(page.path, (c) => {
		const nonce = newKey();
		return c.html(sitePage({ ...page, nonce }), 200, headersOfSite(nonce, isOurOwn(c)));
	});
	if (page.path !== "/") {
		site.get(`${page.path}/`, (c) => c.redirect(page.path, 301));
	}
}

site.get("/robots.txt", (c) => c.text(`User-agent: *\nAllow: /\n\nSitemap: ${home}/sitemap.xml\n`));

const map = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitePages.map(({ path }) => `<url><loc>${home}${path}</loc></url>`).join("\n")}
</urlset>
`;
site.get("/sitemap.xml", (c) =>
	c.body(map, 200, { "Content-Type": "application/xml; charset=utf-8" }),
);
