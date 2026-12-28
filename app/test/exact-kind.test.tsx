import { isExact, isLater, mayBeNewer, readKind, written } from "../src/exact-kind";
import { kinds } from "../src/places";

const old = ["Coffee", "Restaurant", "Pub or bar", "Bakery", "Takeaway"];

it("writes a kind that every version knows, and the exact one beside it", () => {
  expect(written("Sweets and desserts")).toEqual({
    kind: "Bakery",
    exactKind: "Sweets and desserts",
  });
  expect(written("Drinks")).toEqual({ kind: "Coffee", exactKind: "Drinks" });
  expect(written("Bakery")).toEqual({ kind: "Bakery", exactKind: "Bakery" });
  for (const kind of kinds) {
    expect(old).toContain(written(kind).kind);
    expect(readKind(written(kind))).toBe(kind);
  }
});

it("reads the exact kind only when it belongs with the kind", () => {
  expect(readKind({ kind: "Bakery", exactKind: "Sweets and desserts" })).toBe(
    "Sweets and desserts",
  );
  expect(readKind({ kind: "Restaurant", exactKind: "Sweets and desserts" })).toBe("Restaurant");
  expect(readKind({ kind: "Bakery" })).toBe("Bakery");
  for (const exactKind of [7, null, {}, "Fudge", "x".repeat(5000), "toString"]) {
    expect(readKind({ kind: "Bakery", exactKind })).toBe("Bakery");
    expect(isExact({ kind: "Bakery", exactKind })).toBe(false);
  }
  expect(readKind({ kind: "Something later" })).toBeUndefined();
  expect(readKind({ kind: "toString" })).toBeUndefined();
  expect(readKind({})).toBeUndefined();
});

it("tells what an older version said from what this one can be sure of", () => {
  expect(isExact({ kind: "Bakery" })).toBe(false);
  expect(isExact({ kind: "Bakery", exactKind: "Bakery" })).toBe(true);
  expect(isExact({ kind: "Coffee", exactKind: "Drinks" })).toBe(true);
  expect(isExact({ kind: "Bakery", exactKind: "Drinks" })).toBe(false);
  expect(kinds.filter(mayBeNewer)).toEqual(["Coffee", "Bakery"]);
});

it("knows a kind that only a later version has", () => {
  expect(isLater("Brewery")).toBe(true);
  for (const one of [...kinds, undefined, 7, ""]) expect(isLater(one)).toBe(false);
});
