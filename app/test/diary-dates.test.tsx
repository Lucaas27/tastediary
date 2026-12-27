import { findDates } from "../src/diary-dates";

const label = (text: string, today: string) => findDates(text, today)?.label;

it.each([
  // [what was typed, today, what it means]
  ["last spring", "2026-12-27", "March to May 2026"],
  ["last spring", "2026-04-10", "March to May 2025"],
  ["in spring", "2026-04-10", "March to May 2026"],
  ["last spring", "2026-02-28", "March to May 2025"],
  ["last winter", "2026-01-05", "December 2024 to February 2025"],
  ["last winter", "2026-12-27", "December 2025 to February 2026"],
  ["winter last year", "2026-12-27", "December 2025 to February 2026"],
  ["last december", "2026-12-27", "December 2025"],
  ["last november", "2026-12-27", "November 2026"],
  ["last winter", "2026-07-01", "December 2025 to February 2026"],
  ["in winter", "2026-12-01", "December 2026 to February 2027"],
  ["winter 2024", "2026-12-27", "December 2024 to February 2025"],
  ["last summer", "2027-01-01", "June to August 2026"],
  ["in november", "2026-12-27", "November 2026"],
  ["in november", "2026-11-01", "November 2026"],
  ["in november", "2026-10-31", "November 2025"],
  ["in december", "2027-01-01", "December 2026"],
  ["november last year", "2027-01-01", "November 2026"],
  ["last year in november", "2026-12-27", "November 2025"],
  ["last month", "2027-01-31", "December 2026"],
  ["this month", "2026-02-28", "February 2026"],
  ["last year", "2027-01-01", "2026"],
  ["this year", "2027-01-01", "2027"],
  ["in 2024", "2026-12-27", "2024"],
  // 27 December 2026 is a Sunday.
  ["last weekend", "2026-12-27", "19 to 20 December 2026"],
  ["this weekend", "2026-12-27", "26 to 27 December 2026"],
  ["last weekend", "2026-12-28", "26 to 27 December 2026"],
  ["last weekend", "2027-01-05", "2 to 3 January 2027"],
  ["last week", "2027-01-05", "28 December 2026 to 3 January 2027"],
  ["yesterday", "2027-01-01", "31 December 2026"],
  ["last friday", "2026-12-25", "18 December 2026"],
  ["on 31 december", "2026-12-30", "31 December 2025"],
  ["on 29 february 2024", "2027-03-01", "29 February 2024"],
  ["since march", "2026-12-27", "Since 1 March 2026"],
  ["since november", "2026-02-01", "Since 1 November 2025"],
  ["between november and february", "2026-12-27", "November 2026 to February 2027"],
  ["november 2025 to january 2026", "2026-12-27", "November 2025 to January 2026"],
  ["in the last three months", "2026-12-27", "Since 27 September 2026"],
])("%s, on %s", (text, today, expected) => {
  expect(label(text, today)).toBe(expected);
});

it.each(["may i ask", "march", "spring rolls", "last few weeks"])("finds none in %s", (text) =>
  expect(findDates(text, "2026-12-27")).toBeUndefined(),
);

it("leaves the words that it can't use, so that they are said to be missed", () => {
  // Neither is one stretch of time, or a day that there is.
  expect(findDates("june and august", "2026-12-27")).toMatchObject({
    label: "June 2026",
    count: 1,
  });
  expect(findDates("31 june", "2026-12-27")).toMatchObject({ at: 1, count: 1 });
  expect(findDates("29 february", "2027-03-01")).toMatchObject({ at: 1, count: 1 });
});

it("says which words it took", () => {
  expect(findDates("ramen in the spring with ana", "2026-12-27")).toMatchObject({
    from: "2026-03-01",
    to: "2026-05-31",
    at: 1,
    count: 3,
  });
  expect(findDates("february", "2028-03-01")).toMatchObject({ to: "2028-02-29" });
});
