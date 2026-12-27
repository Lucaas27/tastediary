// The time in the UK, wherever the phone is. A dinner is at a UK time, and so is each clue. Worked out
// here, because it is only one rule and a phone's own answer can differ from version to version.

const hour = 3_600_000;
const dayLength = 24 * hour;

/** The last Sunday of a month, at 1.00 UTC, when the UK's clocks change. Months start at 0. */
function lastSunday(year: number, month: number) {
  const last = new Date(Date.UTC(year, month + 1, 0, 1));
  return last.getTime() - last.getUTCDay() * dayLength;
}

/** How far the UK's clocks are ahead of UTC at a moment. */
function ahead(moment: number) {
  const year = new Date(moment).getUTCFullYear();
  return moment >= lastSunday(year, 2) && moment < lastSunday(year, 9) ? hour : 0;
}

/** The day and time on a clock in the UK: "2027-02-13" and "19:30". */
export function ukClock(moment = Date.now()) {
  const text = new Date(moment + ahead(moment)).toISOString();
  return { day: text.slice(0, 10), time: text.slice(11, 16) };
}
export const ukToday = (moment = Date.now()) => ukClock(moment).day;

/** The moment when the UK's clocks say this. */
export function ukMoment(day: string, time: string) {
  const asIfUtc = Date.parse(`${day}T${time}:00Z`);
  const summer = asIfUtc - hour;
  return ahead(summer) === hour ? summer : asIfUtc;
}

export const daysAfter = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * dayLength).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayLength);

/** "7.30pm" for 19:30, and "8pm" for 20:00. */
export function timeName(time: string) {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const past = minutes === 0 ? "" : `.${String(minutes).padStart(2, "0")}`;
  return `${hours % 12 || 12}${past}${hours < 12 ? "am" : "pm"}`;
}
