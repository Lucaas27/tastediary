// `app/src/phone-match.ts`, which `vitest.config.ts` finds. It is part of another project, and this one must
// build without it.
declare module "phone-match" {
	type Words = Array<string>;
	export function findPlace(heard: Words, nearby: Words): string | null;
	export function checkPlace(place: string | null, heard: Words, nearby: Words): string | null;
	export function matchPeople(people: Words, heard: Words, diary: Words): { people: Words };
	export function findDay(day: string | null, heard: Words, today: string): string | null;
	export function checkNumbers(
		score: number | null,
		price: number | null,
	): { score: number | null; price: number | null };
}
