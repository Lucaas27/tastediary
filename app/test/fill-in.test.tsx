import { addToNote, fillIn, type OnForm, swapPerson } from "../src/fill-in";
import { today } from "../src/places";
import type { Said } from "../src/voice";

const empty: OnForm = { price: "", people: [], note: "", dishes: [], dishRatings: [] };
const typed: OnForm = {
  score: 7,
  price: "20",
  visitedOn: "2026-01-02",
  people: ["Ana"],
  note: "By the window",
  dishes: ["Miso ramen"],
  dishRatings: [{ dish: "Miso ramen", rating: "ok" }],
};
const nothing: Said = {
  people: [],
  dishes: [],
  check: { fields: [], people: [] },
  asks: [],
};
const everything: Said = {
  ...nothing,
  score: 9,
  pricePence: 3150,
  day: "2026-02-03",
  people: ["Ben"],
  dishes: [{ name: "Gyoza", rating: "loved", check: false }],
  note: "Ask for the corner table",
};

it("fills in an empty form", () => {
  expect(fillIn(empty, empty, everything).form).toEqual({
    score: 9,
    price: "£31.50",
    visitedOn: "2026-02-03",
    people: ["Ben"],
    note: "Ask for the corner table",
    dishes: ["Gyoza"],
    dishRatings: [{ dish: "Gyoza", rating: "loved" }],
  });
});

it("never clears what wasn't mentioned", () => {
  expect(fillIn(typed, typed, nothing)).toEqual({
    form: typed,
    checks: { fields: [], people: [], dishes: [] },
  });
});

it("changes only what was mentioned, and adds to lists and the note", () => {
  const { form } = fillIn(typed, typed, { ...everything, pricePence: undefined, day: undefined });
  expect(form).toEqual({
    ...typed,
    score: 9,
    people: ["Ana", "Ben"],
    note: "By the window\nAsk for the corner table",
    dishes: ["Miso ramen", "Gyoza"],
    dishRatings: [...typed.dishRatings, { dish: "Gyoza", rating: "loved" }],
  });
});

it("rates the dish that is there, and keeps a rating that wasn't mentioned", () => {
  const rate = (rating?: "loved") =>
    fillIn(typed, typed, { ...nothing, dishes: [{ name: "Ramen", rating, check: false }] }).form;
  expect(rate("loved").dishes).toEqual(["Miso ramen"]);
  expect(rate("loved").dishRatings).toEqual([{ dish: "Miso ramen", rating: "loved" }]);
  expect(rate()).toEqual(typed);
});

it("leaves an unsaid rating and score empty", () => {
  const { form } = fillIn(empty, empty, {
    ...nothing,
    dishes: [{ name: "Gyoza", check: false }],
  });
  expect(form.dishRatings).toEqual([]);
  expect(form.score).toBeUndefined();
});

it("keeps what was changed by hand while the answer was on its way", () => {
  // Each was changed, or taken off, since they spoke.
  const now: OnForm = {
    score: 4,
    price: "12",
    visitedOn: "2026-03-03",
    people: [],
    note: "By the window, cold",
    dishes: [],
    dishRatings: [],
  };
  const { form, checks } = fillIn(now, typed, {
    ...everything,
    people: ["Ana", "Ben"],
    dishes: [
      { name: "Miso ramen", rating: "loved", check: true },
      { name: "Gyoza", check: false },
    ],
    check: { fields: ["score", "price", "day"], people: ["Ana"] },
  });
  expect(form).toEqual({
    ...now,
    people: ["Ben"],
    note: "By the window, cold\nAsk for the corner table",
    dishes: ["Gyoza"],
  });
  expect(checks).toEqual({ fields: [], people: [], dishes: [] });
});

it("keeps a rating that was given by hand meanwhile", () => {
  const now: OnForm = { ...typed, dishRatings: [{ dish: "Miso ramen", rating: "not-again" }] };
  const said: Said = { ...nothing, dishes: [{ name: "Ramen", rating: "loved", check: false }] };
  expect(fillIn(now, typed, said).form.dishRatings).toEqual(now.dishRatings);
});

it("marks only what it put there", () => {
  const { checks } = fillIn(empty, empty, {
    ...everything,
    dishes: [{ name: "Gyoza", check: true }],
    check: { fields: ["score", "note"], people: ["Ben"] },
  });
  expect(checks).toEqual({ fields: ["score", "note"], people: ["Ben"], dishes: ["Gyoza"] });
});

it("puts dishes that don't fit in the note, so that none is lost", () => {
  const dishes = Array.from({ length: 20 }, (_, index) => `Dish ${"abcdefghijklmnopqrst"[index]}`);
  const full = { ...empty, dishes };
  const { form } = fillIn(full, full, {
    ...nothing,
    dishes: [{ name: "Tiramisu", check: false }],
  });
  expect(form.dishes).toEqual(dishes);
  expect(form.note).toBe("Tiramisu");
});

it("says today only when another day was chosen", () => {
  const said = { ...nothing, day: today() };
  expect(fillIn(empty, empty, said).form.visitedOn).toBeUndefined();
  expect(fillIn(typed, typed, said).form.visitedOn).toBe(today());
});

it("adds words to a note once", () => {
  expect(addToNote("", " Lovely ")).toBe("Lovely");
  expect(addToNote("Quiet", "Lovely")).toBe("Quiet\nLovely");
  expect(addToNote("Quiet\nLovely", "Lovely")).toBe("Quiet\nLovely");
  expect(addToNote("Quiet", undefined)).toBe("Quiet");
});

it("swaps a guessed person for the chosen one", () => {
  expect(swapPerson(["Ana", "Ben"], "Ana", "Hana")).toEqual(["Hana", "Ben"]);
  expect(swapPerson(["Ana", "Hana"], "Ana", "Hana")).toEqual(["Hana"]);
  expect(swapPerson(["Ana", "Ben"], "Ana")).toEqual(["Ben"]);
});
