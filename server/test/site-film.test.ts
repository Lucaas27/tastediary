import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { siteFiles } from "../src/site-files.ts";
import { request } from "./people.ts";

const film = siteFiles["film/voice.mp4"];
const whole = async () => (await env.ASSETS.fetch(`https://tastediary.app${film}`)).arrayBuffer();
const ask = (range?: string) =>
	request("GET", film, undefined, undefined, range === undefined ? {} : { Range: range });

// Safari plays a video only from a server that can send part of it. It asks for the first two bytes
// before anything else.
it.each([
	["bytes=0-1", (size: number) => [0, size > 1 ? 1 : 0]],
	["bytes=100-", (size: number) => [100, size - 1]],
	["bytes=-50", (size: number) => [size - 50, size - 1]],
	["bytes=0-99999999", (size: number) => [0, size - 1]],
] as Array<[string, (size: number) => [number, number]]>)("sends %s", async (range, partOf) => {
	const all = await whole();
	const size = all.byteLength;
	const [first, last] = partOf(size);
	const response = await ask(range);
	expect(response.status).toBe(206);
	expect(response.headers.get("Content-Range")).toBe(`bytes ${first}-${last}/${size}`);
	expect(response.headers.get("Accept-Ranges")).toBe("bytes");
	expect(response.headers.get("Content-Type")).toBe("video/mp4");
	expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
	expect(new Uint8Array(await response.arrayBuffer())).toEqual(
		new Uint8Array(all.slice(first, last + 1)),
	);
});

it.each([undefined, "bytes=0-1,5-6", "bytes=5-1", "bytes=-", "lines=1-2"])(
	"sends all of it for %s",
	async (range) => {
		const response = await ask(range);
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Range")).toBeNull();
		expect(response.headers.get("Accept-Ranges")).toBe("bytes");
		expect(response.headers.get("Content-Type")).toBe("video/mp4");
		expect((await response.arrayBuffer()).byteLength).toBe((await whole()).byteLength);
	},
);

it.each(["bytes=99999999-", "bytes=-0"])("has nothing at %s", async (range) => {
	const response = await ask(range);
	expect(response.status).toBe(416);
	expect(response.headers.get("Content-Range")).toBe(`bytes */${(await whole()).byteLength}`);
});

it("knows no other film", async () => {
	expect((await request("GET", "/site/film/other.mp4")).status).toBe(404);
});
