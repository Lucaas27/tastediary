import { today as dayOf, toDate } from "./places";

// Finds the dates in a question about the diary: "last spring", "in November", "since March". A season or
// a month without a year is the latest one that is over or going on, never one still to come. With "last"
// it has to be over. The label always shows the real days or months, so that people can check.

export type DatesSaid = {
  /** The first and the last day, both included. */
  from: string;
  to: string;
  label: string;
};
export type DatesFound = DatesSaid & {
  /** Which words say it. */
  at: number;
  count: number;
};

const months = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const short = months.map((month) => month.slice(0, 3));
/** The month that each one starts with, from 0. */
const seasons: Record<string, number> = { spring: 2, summer: 5, autumn: 8, winter: 11 };
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const numbers = "one two three four five six seven eight nine ten eleven twelve".split(" ");

export const dateWords = [
  ...months,
  ...Object.keys(seasons),
  ...weekdays,
  ..."today yesterday tonight week weekend month months weeks year since last".split(" "),
];

const monthWord = `(?:${months.join("|")}|${short.join("|")}|sept)`;
const seasonWord = `(?:${Object.keys(seasons).join("|")})`;
const year = "(20\\d\\d)";
const which = "(last year|this year)";
const lead = "(?:(?:back )?(?:in|on|during|over|for|from|of|at) )?(?:the )?";

const monthOf = (word: string) => short.indexOf(word.slice(0, 3));
const day = (y: number, m: number, d: number) => dayOf(new Date(y, m, d));
const inFull = (date: string) =>
  toDate(date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const monthsFrom = (y: number, m: number, count: number): DatesSaid => {
  const from = day(y, m, 1);
  const to = day(y, m + count, 0);
  const name = (date: string, withYear: boolean) =>
    toDate(date).toLocaleDateString("en-GB", {
      month: "long",
      ...(withYear && { year: "numeric" }),
    });
  const isOneYear = from.slice(0, 4) === to.slice(0, 4);
  const label = count === 1 ? name(from, true) : `${name(from, !isOneYear)} to ${name(to, true)}`;
  return { from, to, label };
};
const days = (from: string, to: string): DatesSaid => {
  const isOneYear = from.slice(0, 4) === to.slice(0, 4);
  const isOneMonth = from.slice(0, 7) === to.slice(0, 7);
  const start = isOneMonth
    ? String(toDate(from).getDate())
    : isOneYear
      ? inFull(from).replace(/ \d+$/, "")
      : inFull(from);
  return { from, to, label: from === to ? inFull(from) : `${start} to ${inFull(to)}` };
};
const since = (from: string, today: string): DatesSaid => ({
  from,
  to: today,
  label: `Since ${inFull(from)}`,
});

/** The first dates in some words, as `plainWords` has them. */
export function findDates(text: string, today: string): DatesFound | undefined {
  const now = toDate(today);
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const back = (count: number) => day(y, m, d - count);
  const yearOf = (said?: string, whichYear?: string) =>
    said ? Number(said) : whichYear ? y - Number(whichYear === "last year") : undefined;
  /** A run of months, in the year that was said or else the latest one that has begun. */
  const latest = (start: number, count: number, inYear?: number) =>
    monthsFrom(inYear ?? (start <= m ? y : y - 1), start, count);
  const season = (word: string, inYear?: number) => {
    // January and February are still in the winter that began the year before.
    return latest(seasons[word]!, 3, inYear);
  };
  /** "Last winter", said in winter, is the one before. */
  const orBefore = (found: DatesSaid, all: string, make: (inYear: number) => DatesSaid) =>
    /\blast (?!year)/.test(all) && found.to >= today
      ? make(Number(found.from.slice(0, 4)) - 1)
      : found;
  const monday = d - ((now.getDay() + 6) % 7);
  const countOf = (word: string) => Number(word) || numbers.indexOf(word) + 1;

  const monthsTo = ([, first, firstYear, last, lastYear]: (string | undefined)[]) => {
    const [a, b] = [monthOf(first!), monthOf(last!)];
    const count = ((b - a + 12) % 12) + 1;
    const end = yearOf(lastYear);
    const start = yearOf(firstYear) ?? (end === undefined ? undefined : end - Number(b < a));
    const found = latest(a, count, start);
    // Longer than a year, which this can't say.
    return end !== undefined && found.to.slice(0, 4) !== String(end) ? undefined : found;
  };

  const rules: [string, (found: string[]) => DatesSaid | undefined][] = [
    [
      `(?:between|from) (${monthWord})(?: ${year})? (?:and|to|until|till) (${monthWord})(?: ${year})?`,
      (found) => monthsTo(found),
    ],
    [
      `(?:in )?(${monthWord})(?: ${year})? (?:to|until|till) (${monthWord})(?: ${year})?`,
      (found) => monthsTo(found),
    ],
    [
      // Only two that follow each other are one stretch of time.
      `(?:in |during )?(${monthWord}) and (${monthWord})(?: ${year})?`,
      ([all, first, last, said]) =>
        (monthOf(last!) - monthOf(first!) + 12) % 12 === 1
          ? monthsTo([all!, first!, undefined, last!, said])
          : undefined,
    ],
    [
      `since (?:the )?(?:start of |beginning of )?(?:last )?(${monthWord})(?: ${year})?`,
      ([, month, said]) => since(latest(monthOf(month!), 1, yearOf(said)).from, today),
    ],
    [`since (?:last )?(${seasonWord})`, ([, one]) => since(season(one!).from, today)],
    [`since ${year}`, ([, said]) => since(day(Number(said), 0, 1), today)],
    ["since last year", () => since(day(y - 1, 0, 1), today)],
    [
      `${lead}(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${monthWord})(?: ${year})?`,
      ([, date, month, said]) => dayIn(Number(date), monthOf(month!), yearOf(said)),
    ],
    [
      `${lead}(${monthWord}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: ${year})?(?! \\d)`,
      ([, month, date, said]) => dayIn(Number(date), monthOf(month!), yearOf(said)),
    ],
    [
      `${which} (?:in |during )(${monthWord})`,
      ([, whichYear, month]) => latest(monthOf(month!), 1, yearOf(undefined, whichYear)),
    ],
    [
      `${which} (?:in |during )(?:the )?(${seasonWord})`,
      ([, whichYear, one]) => season(one!, yearOf(undefined, whichYear)),
    ],
    [
      `${lead}(?:last |this |past )?(${monthWord})(?: (?:of |in )?(?:${year}|${which}))?`,
      ([all, month, said, whichYear]) => {
        // "May" is a word of its own, and so is "march".
        const isClear = !/^(?:may|march|mar|sat|jan)$/.test(all!);
        if (!isClear) return undefined;
        const inYear = yearOf(said, whichYear);
        const found = latest(monthOf(month!), 1, inYear);
        return inYear === undefined
          ? orBefore(found, all!, (before) => latest(monthOf(month!), 1, before))
          : found;
      },
    ],
    [
      `${lead}(?:last |this |past )?(${seasonWord})(?: (?:of |in )?(?:${year}|${which}))?(?! (?:rolls?|onions?|puddings?|greens?|menu|special)\\b)`,
      ([all, one, said, whichYear]) => {
        const inYear = yearOf(said, whichYear);
        const found = season(one!, inYear);
        return inYear === undefined
          ? orBefore(found, all!, (before) => season(one!, before))
          : found;
      },
    ],
    [
      `${lead}(?:last|past|previous) (\\d{1,2}|${numbers.join("|")}|couple of|few) (day|week|month|year)s?`,
      ([, said, unit]) => {
        const count = said === "couple of" ? 2 : countOf(said!);
        // "The last few weeks" could be any number.
        if (count < 1) return undefined;
        const from =
          unit === "day"
            ? back(count)
            : unit === "week"
              ? back(count * 7)
              : unit === "month"
                ? day(y, m - count, d)
                : day(y - count, m, d);
        return since(from, today);
      },
    ],
    [
      `${lead}(?:last|previous) weekend|${lead}(?:the )?weekend before last`,
      ([all]) => {
        // On a Saturday or a Sunday, this is the one before.
        const from = monday - (all!.includes("before last") ? 9 : 2);
        return days(day(y, m, from), day(y, m, from + 1));
      },
    ],
    [
      `${lead}(?:this )?weekend`,
      () => {
        const isNow = now.getDay() === 0 || now.getDay() === 6;
        const saturday = isNow ? monday + 5 : monday - 2;
        return days(day(y, m, saturday), day(y, m, saturday + 1));
      },
    ],
    [`${lead}(?:last|previous) week`, () => days(day(y, m, monday - 7), day(y, m, monday - 1))],
    ["(?:so far )?this week(?: so far)?", () => days(day(y, m, monday), day(y, m, monday + 6))],
    [`${lead}(?:last|previous) month`, () => monthsFrom(m === 0 ? y - 1 : y, (m + 11) % 12, 1)],
    ["(?:so far )?this month(?: so far)?", () => monthsFrom(y, m, 1)],
    [
      `${lead}past (week|month|year)`,
      ([, unit]) =>
        since(
          unit === "week" ? back(7) : unit === "month" ? day(y, m - 1, d) : day(y - 1, m, d),
          today,
        ),
    ],
    [`${lead}(?:last|previous) year`, () => wholeYear(y - 1)],
    ["(?:so far )?this year(?: so far)?", () => wholeYear(y)],
    [`(?:in|during|for|from|of|over) ${year}`, ([, said]) => wholeYear(Number(said))],
    [`^${year}|${year}$`, ([all]) => wholeYear(Number(all))],
    ["(?:the )?day before yesterday", () => days(back(2), back(2))],
    ["yesterday|last night", () => days(back(1), back(1))],
    ["today|tonight", () => days(today, today)],
    [
      `(?:on |last |on last |this )(${weekdays.join("|")})`,
      ([, weekday]) => {
        const before = (now.getDay() - weekdays.indexOf(weekday!) + 7) % 7 || 7;
        return days(back(before), back(before));
      },
    ],
  ];
  function dayIn(date: number, month: number, inYear?: number) {
    if (date < 1 || date > 31) return undefined;
    const thisYear = day(y, month, date);
    const found = day(inYear ?? (thisYear <= today ? y : y - 1), month, date);
    // There is no 31 June.
    return toDate(found).getMonth() === month ? days(found, found) : undefined;
  }

  for (const [rule, make] of rules) {
    const found = new RegExp(`(?<![^ ])(?:${rule})(?![^ ])`).exec(text);
    const said = found && make([...found]);
    if (!said) continue;
    const at = text.slice(0, found.index).split(" ").length - 1;
    return { ...said, at, count: found[0].split(" ").length };
  }
  return undefined;
}

const wholeYear = (one: number): DatesSaid => ({
  from: `${one}-01-01`,
  to: `${one}-12-31`,
  label: String(one),
});
