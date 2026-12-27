import type { Feature } from "./ai-limits.ts";

/** "What should I order?", for `ai-limits.ts`. The numbers are in cloudflare.config.ts. */
export const whatToOrder: Feature = {
	name: "order",
	limits: (env) => ({
		each: env.ORDER_A_DAY_EACH,
		inAll: env.ORDER_A_DAY_IN_ALL,
		dollars: env.ORDER_DOLLARS_A_MONTH,
	}),
	tables: { counts: "order_counts", alarms: "order_alarms" },
	letters: {
		day: {
			subject: "What should I order? is near today’s limit",
			text: "Four fifths of what everyone together may use today, in UTC, is used. At the limit, nobody gets suggestions until tomorrow.",
		},
		month: {
			subject: "What should I order? is near this month’s limit",
			text: "Four fifths of what it may cost this month, in UTC, is spent. At the limit, nobody gets suggestions until next month.",
		},
		credit: {
			subject: "What should I order? has no credit left",
			text: "Cloudflare turned it down because the credit paid in advance has run out. Nobody gets suggestions. Add credit under AI, AI Gateway in Cloudflare’s dashboard, or leave it off. If it goes on, this comes once a day.",
		},
	},
};
