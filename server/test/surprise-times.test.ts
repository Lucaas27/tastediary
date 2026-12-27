import { expect, it } from "vite-plus/test";
import { canBeThen, cluesOpen, isDay, isTime, timeInUK } from "../src/surprise-times.ts";

const exact = (day: string, at: string) => new Date(timeInUK(day, at)).toISOString();

const opens = (day: string) => cluesOpen(day).map((time) => new Date(time).toISOString());

it.each([
	["in winter", "2027-02-13", "19:30", "2027-02-13T19:30:00.000Z"],
	["in summer", "2027-07-03", "19:30", "2027-07-03T18:30:00.000Z"],
	["the evening before summer time", "2027-03-27", "19:30", "2027-03-27T19:30:00.000Z"],
	["the evening that summer time began", "2027-03-28", "19:30", "2027-03-28T18:30:00.000Z"],
	["the evening before winter time", "2026-10-24", "19:30", "2026-10-24T18:30:00.000Z"],
	["the evening that winter time began", "2026-10-25", "19:30", "2026-10-25T19:30:00.000Z"],
	["an hour that never comes", "2027-03-28", "01:30", "2027-03-28T01:30:00.000Z"],
	["an hour that comes twice", "2026-10-25", "01:30", "2026-10-25T00:30:00.000Z"],
	["just after midnight in summer", "2027-07-03", "00:15", "2027-07-02T23:15:00.000Z"],
])("knows the exact time %s", (_, day, at, expected) => {
	expect(exact(day, at)).toBe(expected);
});

it("opens clues at 9 in the UK, two days before and the day before, over a change of the clocks", () => {
	expect(opens("2027-02-13").slice(1)).toEqual([
		"2027-02-11T09:00:00.000Z",
		"2027-02-12T09:00:00.000Z",
	]);
	expect(opens("2027-03-29").slice(1)).toEqual([
		"2027-03-27T09:00:00.000Z",
		"2027-03-28T08:00:00.000Z",
	]);
	expect(opens("2027-03-01").slice(1)).toEqual([
		"2027-02-27T09:00:00.000Z",
		"2027-02-28T09:00:00.000Z",
	]);
});

it("takes only real days and times", () => {
	expect(["2027-02-28", "2028-02-29"].map(isDay)).toEqual([true, true]);
	for (const day of ["2027-02-29", "2027-13-01", "2027-00-10", "27-02-13", "2027-2-13", "", "x"]) {
		expect([day, isDay(day)]).toEqual([day, false]);
	}
	expect(["00:00", "19:30", "23:59"].map(isTime)).toEqual([true, true, true]);
	for (const at of ["24:00", "19:60", "7:30", "19.30", "19:30:00", ""]) {
		expect([at, isTime(at)]).toEqual([at, false]);
	}
});

it("wants dinner in the future, up to 60 days ahead", () => {
	const now = Date.parse("2027-02-10T12:00:00Z");
	expect(canBeThen("2027-02-10", "12:01", now)).toBe(true);
	expect(canBeThen("2027-02-10", "12:00", now)).toBe(false);
	expect(canBeThen("2027-02-09", "19:30", now)).toBe(false);
	// The whole of the last day, so that a phone can offer it.
	expect(canBeThen("2027-04-11", "23:59", now)).toBe(true);
	expect(canBeThen("2027-04-12", "00:00", now)).toBe(false);
});
