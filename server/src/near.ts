import type { Context } from "hono";
import type { SignedIn } from "./signed-in.ts";

// What someone asks about a part of the world, for public lists and for the scores that people share.

const widestKm = 25;
const kmInADegree = 111.32;

/**
 * What was asked, as text. The town and the place come in the body, because an address can be
 * recorded on its way here. Versions of the app up to 1.24 put them in the address, which only
 * workers.dev takes. See own-address.ts.
 */
export async function askedFrom(c: Context<SignedIn>): Promise<Record<string, string | undefined>> {
	if (c.req.method !== "POST") {
		return c.req.query();
	}
	const sent: unknown = await c.req.json().catch(() => undefined);
	return Object.fromEntries(
		Object.entries(typeof sent === "object" && sent !== null ? sent : {}).flatMap(
			([name, value]: [string, unknown]) =>
				typeof value === "string" || typeof value === "number" ? [[name, String(value)]] : [],
		),
	);
}

/** The square around a town. Never logged or kept, because someone may be looking near home. */
export function nearFrom({ latitude, longitude, km }: Record<string, string | undefined>) {
	const [lat, lon, reach] = [latitude, longitude, km].map((text) =>
		text ? Number(text) : Number.NaN,
	);
	if (
		lat === undefined ||
		lon === undefined ||
		reach === undefined ||
		!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && reach > 0 && reach <= widestKm)
	) {
		return undefined;
	}
	const tall = reach / kmInADegree;
	const wide = tall / Math.cos((lat * Math.PI) / 180);
	return { south: lat - tall, north: lat + tall, west: lon - wide, east: lon + wide };
}
