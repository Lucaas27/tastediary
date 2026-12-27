import type { Feature } from "./ai-limits.ts";

/** "Log a visit by voice", for `ai-limits.ts`. The numbers are in cloudflare.config.ts. */
export const byVoice: Feature = {
	name: "voice",
	limits: (env) => ({
		each: env.VOICE_A_DAY_EACH,
		inAll: env.VOICE_A_DAY_IN_ALL,
		dollars: env.VOICE_DOLLARS_A_MONTH,
	}),
	tables: { counts: "voice_counts", alarms: "voice_alarms" },
	letters: {
		day: {
			subject: "Logging by voice is near today’s limit",
			text: "Four fifths of what everyone together may use today, in UTC, is used. At the limit, the ordinary form opens instead, until tomorrow.",
		},
		month: {
			subject: "Logging by voice is near this month’s limit",
			text: "Four fifths of what it may cost this month, in UTC, is spent. At the limit, the ordinary form opens instead, until next month.",
		},
		credit: {
			subject: "Logging by voice has no credit left",
			text: "Cloudflare turned it down because the credit paid in advance has run out. The ordinary form opens instead. Add credit under AI, AI Gateway in Cloudflare’s dashboard, or leave it off. If it goes on, this comes once a day.",
		},
	},
};
