import { expectedWords, likelyDishes } from "../src/listening";

const visit = (visitedOn: string, ...dishes: string[]) => ({ visitedOn, dishes });
const today = "2026-12-27";

it("expects places and people first, and dishes in what is left of Apple's hundred", () => {
  const people = Array.from({ length: 55 }, (_, index) => `Person${index}`);
  const dishes = Array.from({ length: 30 }, (_, index) => `Dish${index}`);
  const places = Array.from({ length: 50 }, (_, index) => `The Place${index} Pizza Kitchen`);
  const words = expectedWords(places, people, dishes);
  expect(words).toHaveLength(100);
  expect(words[0]).toBe("Place0 Pizza");
  expect(words.slice(40, 95)).toEqual(people);
  expect(words.slice(95)).toEqual(dishes.slice(0, 5));
  expect(expectedWords(["Kiln House"], ["Ana"], ["Chicken tikka masala", "ana"])).toEqual([
    "Kiln House",
    "Ana",
    "Chicken tikka",
  ]);
});

it("puts the dishes of the chosen place first, then those had often and lately", () => {
  const saved = [
    { name: "Momo Shack", visits: [visit("2026-12-20", "Chilli momo", "Rice")] },
    { name: "Kiln House", visits: [visit("2025-01-01", "Lamb chops")] },
    { name: "Pier Nine", visits: [visit("2026-12-01", "rice"), visit("2026-06-01", "Crab")] },
    // A place to try has no visits.
    { name: "Green Fig" },
  ];
  expect(likelyDishes(saved, undefined, today)).toEqual([
    "Rice",
    "Chilli momo",
    "Crab",
    "Lamb chops",
  ]);
  expect(likelyDishes(saved, "Kiln House", today)[0]).toBe("Lamb chops");
});
