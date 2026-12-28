import { type PickedPhoto, sortIntoMeals, spanOf } from "../src/past-meals";
import type { Position } from "../src/squares";

const here: Position = { longitude: -2.2, latitude: 53.4 };
/** The same spot, this many metres further north. */
const north = (metres: number): Position => ({ ...here, latitude: 53.4 + metres / 111_195 });
const photo = (uri: string, day?: string, position?: Position): PickedPhoto => ({
  uri,
  day,
  position,
});
const sorted = (...photos: PickedPhoto[]) =>
  sortIntoMeals(photos).map(({ photos: all }) => all.map(({ uri }) => uri).join(""));

describe("sorting photos into meals", () => {
  it("makes one meal of each day, the latest first", () => {
    expect(
      sorted(photo("a", "2025-03-01"), photo("b", "2025-12-12"), photo("c", "2025-03-01")),
    ).toEqual(["b", "ac"]);
  });

  it("tells two places on one day apart, but not two corners of one place", () => {
    expect(
      sorted(
        photo("a", "2025-12-12", here),
        photo("b", "2025-12-12", north(80)),
        photo("c", "2025-12-12", north(900)),
      ),
    ).toEqual(["ab", "c"]);
  });

  it("puts one that doesn't say where with the only place of that day", () => {
    const [meal] = sortIntoMeals([photo("a", "2025-12-12"), photo("b", "2025-12-12", here)]);
    expect(meal).toMatchObject({ day: "2025-12-12", position: here });
    expect(meal!.photos).toHaveLength(2);
  });

  it("doesn't guess between two places on that day", () => {
    expect(
      sorted(
        photo("a", "2025-12-12", here),
        photo("b", "2025-12-12", north(900)),
        photo("c", "2025-12-12"),
      ),
    ).toEqual(["a", "b", "c"]);
  });

  it("puts one that says nothing with the only meal there is", () => {
    expect(sorted(photo("a"), photo("b", "2025-12-12", here))).toEqual(["ba"]);
  });

  it("keeps those that say nothing apart from several meals, and last", () => {
    expect(
      sorted(photo("a"), photo("b", "2025-12-12"), photo("c", "2025-12-13"), photo("d")),
    ).toEqual(["c", "b", "ad"]);
  });

  it("uses the place of one without a day, and never makes up its day", () => {
    const meals = sortIntoMeals([
      photo("a", "2025-12-12", here),
      photo("b", undefined, north(50)),
      photo("c", undefined, north(5000)),
    ]);
    expect(meals.map(({ photos, day }) => [photos.length, day])).toEqual([
      [2, "2025-12-12"],
      [1, undefined],
    ]);
  });

  it("makes nothing of nothing", () => {
    expect(sortIntoMeals([])).toEqual([]);
  });
});

it("says which months the visits are from", () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 28) });
  expect(spanOf(["2026-12-12", "2026-03-01"])).toBe("From March to December");
  expect(spanOf(["2026-12-12", "2026-12-01"])).toBe("In December");
  expect(spanOf(["2024-05-02"])).toBe("In May 2024");
  expect(spanOf(["2026-01-02", "2025-11-12"])).toBe("From November 2025 to January 2026");
  expect(spanOf(["2025-04-02", "2025-11-12"])).toBe("From April to November 2025");
  jest.useRealTimers();
});
