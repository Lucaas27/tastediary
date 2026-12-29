// When a surprise dinner starts, and when each clue opens. Everything is in UK time, with its summer time.

const aDay = 24 * 60 * 60 * 1000;
const anHour = 60 * 60 * 1000;
/** How long the link still works after dinner time. */
export const staysFor = 7 * aDay;
/** How many days ahead dinner may be. */
const furthest = 60;

// Swedish, because it writes "2027-02-13 19:30".
const clock = new Intl.DateTimeFormat("sv-SE", {
	timeZone: "Europe/London",
	dateStyle: "short",
	timeStyle: "short",
});

const daysAfter = (day: string, days: number) =>
	new Date(Date.parse(`${day}T00:00:00Z`) + days * aDay).toISOString().slice(0, 10);

/**
 * The exact time of a day and time in the UK, in milliseconds. Of an hour that comes twice, when summer
 * time ends, it is the first. One that is skipped, when it begins, counts as an hour later.
 */
export function timeInUK(day: string, at: string) {
	const inWinter = Date.parse(`${day}T${at}:00Z`);
	const inSummer = inWinter - anHour;
	return clock.format(inSummer) === `${day} ${at}` ? inSummer : inWinter;
}

/** When the first, second and third clue open. The first is open from the start. */
export const cluesOpen = (day: string) => [
	0,
	timeInUK(daysAfter(day, -2), "09:00"),
	timeInUK(daysAfter(day, -1), "09:00"),
];

export const isDay = (day: string) =>
	/^20\d\d-\d\d-\d\d$/.test(day) &&
	!Number.isNaN(Date.parse(`${day}T00:00:00Z`)) &&
	daysAfter(day, 0) === day;

export const isTime = (at: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(at);

/** Whether a day is at most so many days ahead in the UK. */
export const isWithin = (day: string, days: number, now: number) =>
	day <= daysAfter(clock.format(now).slice(0, 10), days);

/** Whether dinner can be then: still to come, and not too far ahead. */
export const canBeThen = (day: string, at: string, now: number) =>
	timeInUK(day, at) > now && isWithin(day, furthest, now);
