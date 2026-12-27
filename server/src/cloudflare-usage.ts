declare global {
	namespace Cloudflare {
		interface Env {
			/**
			 * A key that may only read our account's usage, and which account that is. They aren't in
			 * cloudflare.config.ts, because a deploy fails when a secret named there isn't set. Without
			 * them the page for reports says that it can't show the usage.
			 */
			USAGE_KEY?: string;
			USAGE_ACCOUNT?: string;
		}
	}
}

// How much of Cloudflare's free limits our whole account has used, for the owner. They are totals: they
// say nothing about anyone. https://developers.cloudflare.com/analytics/graphql-api/

const address = "https://api.cloudflare.com/client/v4/graphql";
const patience = 5000;

/** Free for the whole account. The days are in UTC. See docs/outside-services.md. */
export const freeLimits = {
	requests: 100_000,
	rowsRead: 5_000_000,
	rowsWritten: 100_000,
	bytes: 10 * 1000 ** 3,
};
export type Usage = Record<keyof typeof freeLimits, number> & {
	/** Requests to our own live server that ended in an error. */
	errors: number;
};
/** Its name in cloudflare.config.ts. */
const liveServer = "tastediary";

const question = `query($account: string!, $from: Time!, $day: Date!, $server: string!) {
	viewer { accounts(filter: { accountTag: $account }) {
		requests: workersInvocationsAdaptive(limit: 1, filter: { datetime_geq: $from }) { sum { requests } }
		ours: workersInvocationsAdaptive(limit: 1, filter: { datetime_geq: $from, scriptName: $server }) {
			sum { errors }
		}
		rows: d1AnalyticsAdaptiveGroups(limit: 1, filter: { date_geq: $day }) { sum { rowsRead rowsWritten } }
		files: r2StorageAdaptiveGroups(limit: 100, filter: { date_geq: $day }) {
			max { payloadSize metadataSize } dimensions { bucketName }
		}
	} }
}`;

type Answer = {
	data?: {
		viewer?: {
			accounts?: Array<{
				requests: Array<{ sum: { requests: number } }>;
				ours: Array<{ sum: { errors: number } }>;
				rows: Array<{ sum: { rowsRead: number; rowsWritten: number } }>;
				files: Array<{ max: { payloadSize: number; metadataSize: number } }>;
			}>;
		};
	} | null;
};

/** Today's usage, "no key" while we have none, or nothing when Cloudflare doesn't answer. */
export async function usageToday(
	{ USAGE_KEY: key, USAGE_ACCOUNT: account }: Cloudflare.Env,
	now = new Date(),
): Promise<Usage | "no key" | undefined> {
	if (!key || !account) {
		return "no key";
	}
	const day = now.toISOString().slice(0, 10);
	try {
		const response = await fetch(address, {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
			body: JSON.stringify({
				query: question,
				variables: { account, day, from: `${day}T00:00:00Z`, server: liveServer },
			}),
			// Another address must not get the key.
			redirect: "manual",
			signal: AbortSignal.timeout(patience),
		});
		const { data }: Answer = await response.json();
		const found = data?.viewer?.accounts?.[0];
		if (!response.ok || !found) {
			throw new Error(`Cloudflare didn’t give our usage: ${response.status}`);
		}
		const { requests, ours, rows, files } = found;
		return {
			// Nothing yet today is an empty list.
			requests: requests[0]?.sum.requests ?? 0,
			errors: ours[0]?.sum.errors ?? 0,
			rowsRead: rows[0]?.sum.rowsRead ?? 0,
			rowsWritten: rows[0]?.sum.rowsWritten ?? 0,
			bytes: files.reduce((sum, { max }) => sum + max.payloadSize + max.metadataSize, 0),
		};
	} catch (error) {
		console.error(error);
		return undefined;
	}
}
