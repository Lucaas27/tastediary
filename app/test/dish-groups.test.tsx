import {
  groupCalled,
  groupName,
  groupNames,
  isInGroup,
  isWorthFinding,
  widestGroup,
} from "../src/dish-groups";

it.each([
  "Coffee",
  "Latte",
  "Iced oat latte",
  "Flat white",
  "2 flat whites",
  "Cappuccino",
  "Espresso",
  "Double espresso",
  "Filter coffee",
])("takes %s as a coffee", (dish) => {
  expect(isInGroup(dish, "coffee")).toBe(true);
  expect(widestGroup(dish)).toBe("coffee");
});

it.each([
  "Chai latte",
  "Matcha latte",
  "Coffee cake",
  "Espresso martini",
  "Tiramisu",
  "Coffee ice cream",
  "Tea",
  "Filtered water",
])("doesn't take %s as a coffee", (dish) => {
  expect(isInGroup(dish, "coffee")).toBe(false);
});

it("takes every ramen as a ramen", () => {
  for (const dish of ["Ramen", "Shio ramen", "Black garlic ramen", "Spicy miso RAMEN"])
    expect([dish, widestGroup(dish)]).toEqual([dish, "ramen"]);
  expect(isInGroup("Miso soup", "ramen")).toBe(false);
});

it("keeps to a narrower choice", () => {
  const flatWhite = groupCalled("Flat white")!;
  expect(isInGroup("Oat flat white", flatWhite)).toBe(true);
  expect(isInGroup("Flat Whites", flatWhite)).toBe(true);
  expect(isInGroup("Latte", flatWhite)).toBe(false);
  expect(isInGroup("Coffee", flatWhite)).toBe(false);
  // Typed in full, a wide one is all of them.
  expect(groupCalled("coffees")).toBe("coffee");
  expect(groupCalled("Burger")).toBe(groupCalled("burgers"));
  expect(isInGroup("Cheeseburger", groupCalled("burger")!)).toBe(true);
});

it("has nothing to say about no words, and stays within what the server takes", () => {
  expect(groupCalled("  !? ")).toBeUndefined();
  expect(groupCalled("very ".repeat(30))!.length).toBeLessThanOrEqual(60);
  expect(isInGroup("very ".repeat(30), groupCalled("very ".repeat(30))!)).toBe(true);
});

it("names them as someone would say them", () => {
  expect(groupName("ramen")).toBe("ramen");
  expect(groupName("coffee")).toBe("coffee");
  expect(groupName(groupCalled("burgers")!)).toBe("burger");
  expect(groupNames(groupCalled("burgers")!)).toBe("burgers");
  // As they write it themselves.
  expect(groupName(groupCalled("Crème brûlée")!, ["Tea", "Crème brûlée"])).toBe("crème brûlée");
});

it("never looks for the best tap water", () => {
  expect(isWorthFinding(groupCalled("Tap water")!)).toBe(false);
  expect(isWorthFinding(groupCalled("Ramen")!)).toBe(true);
});
