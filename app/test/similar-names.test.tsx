import { similarNames } from "../src/similar-names";

const people = (...names: string[]) =>
  names.map((name, index) => ({ name, visits: names.length - index }));
const found = (name: string, ...names: string[]) =>
  similarNames(name, people(...names)).map((one) => one.name);

it("finds the same name, the same first name and longer or shorter ones, the closest first", () => {
  expect(found("Sam", "Samantha", "Tom", "Sammy", "Sam Reed", "sam ")).toEqual([
    "sam ",
    "Sam Reed",
    "Samantha",
    "Sammy",
  ]);
  expect(found("Samantha Jones", "Sam")).toEqual(["Sam"]);
});

it("finds one letter more, fewer or different, in names of four letters or more", () => {
  expect(found("Priya", "Priyo", "Prya", "Priyaa", "Pria", "Maya")).toEqual([
    "Priyaa",
    "Priyo",
    "Prya",
    "Pria",
  ]);
  // Short names are too often somebody else.
  expect(found("Ana", "Ava", "Anna", "Ann")).toEqual([]);
});

it("finds nobody for a name that is empty or like no other", () => {
  expect(found("", "Sam")).toEqual([]);
  expect(found("Mum", "Sam", "Ana")).toEqual([]);
});
