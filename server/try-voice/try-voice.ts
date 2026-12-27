import { env } from "cloudflare:workers";
import { checkNumbers, checkPlace, findDay, findPlace, matchPeople } from "phone-match";
import { expect, it } from "vite-plus/test";
import { askAI, mostItCosts, reader } from "../src/ai.ts";
import { questionAbout, saidFrom, visitFrom } from "../src/voice-visit.ts";
import { grade } from "./grade.ts";
import type { Form } from "./grade.ts";
import natural from "./natural.json";
import spoken from "./spoken.json";
import written from "./written.json";

declare global {
	namespace Cloudflare {
		interface Env {
			TRY_SET?: string;
			TRY_PART?: string;
			TRY_DOLLARS?: string;
		}
	}
}

// See `vitest.config.ts` beside this. Everything here is made up. The real thing is used from the
// server's question to its check of the answer, and then the phone's own matching by sound.

type Example = {
	id: number;
	heard: Array<string>;
	nearby: Array<string>;
	diary: Array<string>;
	today: string;
	/** A form that was filled in before, or a place that was chosen first. */
	chosen: string | null;
	onForm: Array<string>;
	wanted: Form;
};

/** Long ones, as people talk. Whatever else changes, no more than this many are asked about. */
const mostNatural = 6;
const isNatural = env.TRY_SET === "natural";

const examples: Array<Example> = isNatural
	? natural.examples.slice(0, mostNatural).map(({ id, words, expect: wanted }) => ({
			id,
			heard: [words],
			nearby: natural.nearbyPlaces,
			diary: natural.diaryPeople,
			today: natural.today,
			chosen: null,
			onForm: [],
			wanted,
		}))
	: env.TRY_SET === "spoken"
		? spoken.examples
				.filter(({ set }) => set === env.TRY_PART)
				.map(({ id, region, heard, expect: wanted }) => {
					const { nearbyPlaces, diaryPeople } = spoken.regions[region === 1 ? "1" : "2"];
					return {
						id,
						heard: [heard.hints, heard.new],
						nearby: nearbyPlaces,
						diary: diaryPeople,
						today: spoken.today,
						chosen: null,
						onForm: [],
						wanted,
					};
				})
		: written.examples
				.filter(({ set }) => set === env.TRY_PART)
				.map(({ id, words, form, chosen, expect: wanted }) => ({
					id,
					heard: [words],
					nearby: written.nearbyPlaces,
					diary: written.diaryPeople,
					today: written.today,
					chosen: form?.place ?? chosen ?? null,
					onForm: form?.dishes ?? [],
					wanted,
				}));

/** Cloudflare lets the account ask this model 50 times a minute. */
const between = 1400;
const wait = (time: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, time);
	});

it("fills in the made-up visits", async () => {
	expect(examples.length).toBeGreaterThan(0);
	const most = Number(env.TRY_DOLLARS) * 1e6;
	let spent = 0;
	const lines: Array<string> = [];
	const times: Array<number> = [];
	const tally = { passed: 0, perfect: 0, invented: 0, unanswered: 0 };
	for (const { id, heard, nearby, diary, today, chosen, onForm, wanted } of examples) {
		const found = chosen ?? findPlace(heard, nearby);
		const said = saidFrom({ heard, places: found ? [found] : nearby, today });
		if (!said) {
			throw new Error(`Example ${id} can't be sent`);
		}
		const question = questionAbout(said);
		if (spent + mostItCosts(reader, question) > most) {
			lines.push(`Stopped before example ${id}, to stay under $${env.TRY_DOLLARS}`);
			break;
		}
		const began = Date.now();
		const outcome = await askAI(env, reader, question);
		const took = Date.now() - began;
		times.push(took);
		spent += outcome.spent;
		const visit = "answer" in outcome ? visitFrom(outcome.answer, said) : undefined;
		if (visit) {
			const got: Form = {
				...visit,
				...checkNumbers(visit.score, visit.price),
				place: chosen ?? checkPlace(visit.place, heard, nearby),
				day: findDay(visit.day, heard, today),
				people: matchPeople(visit.people, heard, diary).people,
				// Nothing new was said about one that is there already.
				dishes: visit.dishes.filter(({ name, rating }) => rating || !onForm.includes(name)),
			};
			if (isNatural) {
				lines.push(
					`${id} in ${took} ms, $${(outcome.spent / 1e6).toFixed(6)}: ${JSON.stringify(got)}`,
					`   unsure of ${JSON.stringify(visit.unsure)}`,
				);
			}
			const { fixes, invented, passed } = grade(got, wanted, today);
			tally.passed += Number(passed);
			tally.perfect += Number(fixes.length === 0);
			tally.invented += Number(invented.length > 0);
			if (fixes.length > 0) {
				lines.push(`${passed ? "pass" : "FAIL"} ${id}: ${fixes.join("; ")}`);
			}
		} else {
			// No answer is a failure, never one small fix.
			tally.unanswered += 1;
			lines.push(`FAIL ${id}: ${"problem" in outcome ? outcome.problem : "wrong shape"}`);
		}
		await wait(Math.max(0, between - took));
	}
	times.sort((a, b) => a - b);
	console.log(
		[
			...lines,
			`${reader.name}, ${env.TRY_SET} ${env.TRY_PART}: ${tally.passed} of ${examples.length} passed`,
			`${tally.perfect} without a fix, ${tally.invented} with something made up, ${tally.unanswered} without an answer`,
			`Usually ${times[Math.floor(times.length / 2)] ?? 0} ms, at most ${times.at(-1) ?? 0} ms`,
			`It cost $${(spent / 1e6).toFixed(4)}`,
		].join("\n"),
	);
});
