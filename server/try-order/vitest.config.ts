import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { env } from "node:process";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

// `npm run try-order` asks the real AI about made-up menus, with your own Cloudflare sign-in, and pays for it
// from our credit: about 3 cents for all of them. Never in a check that runs by itself.
if (env.CI) {
	throw new Error("This costs money, so it only runs by hand");
}

/** Every answer that was paid for, on this Mac only. The same question is never paid for twice. */
const saved = `${import.meta.dirname}/saved-answers.log`;

export default defineConfig({
	root: `${import.meta.dirname}/..`,
	plugins: [
		cloudflareTest({
			config: true,
			remoteBindings: true,
			miniflare: {
				bindings: {
					// Which examples, such as "3,17". Empty for all.
					TRY_ONLY: env.TRY_ONLY ?? "",
					// Stops before all the saved answers together have cost more dollars than this. 0 only marks
					// what is saved.
					TRY_DOLLARS: env.TRY_DOLLARS ?? "0.05",
					TRY_SAVED: existsSync(saved) ? readFileSync(saved, "utf8") : "",
				},
			},
		}),
	],
	test: {
		include: ["try-order/try-order.ts"],
		testTimeout: 15 * 60 * 1000,
		// The one that is chosen for agents hides what a test prints.
		reporters: ["verbose"],
		// The test runs where it can't write files.
		onConsoleLog(text) {
			const answers = text.split("\n").filter((line) => line.startsWith('{"saved"'));
			if (answers.length === 0) {
				return undefined;
			}
			appendFileSync(saved, `${answers.join("\n")}\n`);
			return false;
		},
	},
});
