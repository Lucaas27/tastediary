import { env } from "node:process";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

// `npm run try-voice` asks the real AI about made-up visits, with your own Cloudflare sign-in, and pays
// for it from our credit: about 1 cent for the 78 written ones. Never in a check that runs by itself.
if (env.CI) {
	throw new Error("This costs money, so it only runs by hand");
}

export default defineConfig({
	root: `${import.meta.dirname}/..`,
	plugins: [
		cloudflareTest({
			config: true,
			remoteBindings: true,
			miniflare: {
				bindings: {
					// Which examples: "written" or "spoken", and which part of them, or the six that are "natural".
					TRY_SET: env.TRY_SET ?? "written",
					TRY_PART: env.TRY_PART ?? "test",
					// Stops before it has spent more dollars than this.
					TRY_DOLLARS: env.TRY_DOLLARS ?? "0.05",
				},
			},
		}),
	],
	resolve: {
		alias: {
			// The phone's half of the work. The app's packages must be installed, for its settings.
			"phone-match": env.TRY_PHONE ?? `${import.meta.dirname}/../../app/src/phone-match.ts`,
		},
	},
	test: {
		include: ["try-voice/try-voice.ts"],
		testTimeout: 15 * 60 * 1000,
		// The one that is chosen for agents hides what a test prints.
		reporters: ["verbose"],
	},
});
