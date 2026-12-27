import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { siteFiles } from "../src/site-files.ts";
import type { SiteFile } from "../src/site-files.ts";

const fetchFile = (path: string) => env.ASSETS.fetch(`https://tastediary.app${path}`);

it.each(Object.values(siteFiles))("has %s, and says to keep it", async (path) => {
	const response = await fetchFile(path);
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
	await response.body?.cancel();
});

it.each([
	["onest.woff2", 45_000],
	["two-720.webp", 80_000],
] as Array<[SiteFile, number]>)(
	"keeps %s small, because the first screen needs it",
	async (name, most) => {
		const response = await fetchFile(siteFiles[name]);
		expect((await response.arrayBuffer()).byteLength).toBeLessThan(most);
	},
);
