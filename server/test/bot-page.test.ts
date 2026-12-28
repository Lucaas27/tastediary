import { expect, it } from "vite-plus/test";
import { request } from "./people.ts";

it("tells owners of websites about the bot, and runs and fetches nothing", async () => {
	const response = await request("GET", "/bot");
	const html = await response.text();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
	expect(response.headers.get("Cache-Control")).toContain("no-transform");
	expect(html).toContain("<h1>About TasteDiaryBot</h1>");
	expect(html).toContain("User-agent: TasteDiaryBot\nDisallow: /");
	expect(html).toContain('<a href="mailto:hello@tastediary.app">');
	expect(html).not.toMatch(/<script|<link|<img|\ssrc=|\sstyle=/);
});
