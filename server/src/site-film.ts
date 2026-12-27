import { Hono } from "hono";
import { notTooManyPages } from "./not-too-often.ts";
import { siteFiles } from "./site-files.ts";

// The video of the website. Cloudflare's static files always send a whole file, and Safari plays a
// video only from a server that can send part of one, so this one goes through here.

export const siteFilm = new Hono<{ Bindings: Cloudflare.Env }>();

const film = siteFiles["film/voice.mp4"];

/** The first and last byte asked for, "none" if there are none, or undefined to send all of it. */
function partOf(range: string | undefined, size: number): [number, number] | "none" | undefined {
	const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? "") ?? [];
	if (from === undefined || to === undefined || (from === "" && to === "")) {
		return undefined;
	}
	// "-50" is the last 50.
	const first = from === "" ? Math.max(0, size - Number(to)) : Number(from);
	const last = from === "" || to === "" ? size - 1 : Math.min(Number(to), size - 1);
	if (first >= size) {
		return "none";
	}
	return from !== "" && to !== "" && Number(to) < first ? undefined : [first, last];
}

siteFilm.get("/site/film/:name", notTooManyPages, async (c) => {
	if (c.req.path !== film) {
		return c.notFound();
	}
	const file = await c.env.ASSETS.fetch(new URL(film, c.req.url));
	if (!file.ok) {
		throw new Error("The website's video is missing");
	}
	const all = await file.arrayBuffer();
	const size = all.byteLength;
	const headers = {
		"Accept-Ranges": "bytes",
		"Cache-Control": "public, max-age=31536000, immutable",
		"Content-Type": "video/mp4",
		"X-Content-Type-Options": "nosniff",
	};
	const part = partOf(c.req.header("Range"), size);
	if (part === "none") {
		return c.body(null, 416, { "Content-Range": `bytes */${size}` });
	}
	if (!part) {
		return c.body(all, 200, headers);
	}
	const [first, last] = part;
	return c.body(all.slice(first, last + 1), 206, {
		...headers,
		"Content-Range": `bytes ${first}-${last}/${size}`,
	});
});
