import { loadSmallAreas } from "../src/areas";
import { eatSaid } from "../src/eat-said";

const leeds = { latitude: 53.7974, longitude: -1.5438 };
const known = [
  { id: "ana", name: "Ana" },
  { id: "sam", name: "Sam Okoro" },
  { id: "priya", name: "Priya" },
];
const hear = async (words: string, people = known) => {
  const said = await eatSaid([words], people, leeds);
  return {
    ...said,
    town: typeof said.town === "object" ? said.town.name : said.town,
    eating: said.eating?.sort(),
  };
};
beforeAll(loadSmallAreas);

describe("what someone says", () => {
  it.each([
    [
      "Somewhere for me, Ana and Sam in Leeds, and we fancy a curry",
      { town: "Leeds", eating: ["ana", "sam"], fancy: { food: "indian" } },
    ],
    [
      "for me, Ana and Sam in Leeds, and we fancy a curry",
      { town: "Leeds", eating: ["ana", "sam"], fancy: { food: "indian" } },
    ],
    ["Ramen in York", { town: "York", fancy: { food: "ramen" } }],
    ["We fancy noodles", { fancy: { food: "ramen" } }],
    ["In York", { town: "York" }],
    ["York", { town: "York" }],
    ["Me and Anna", { eating: ["ana"] }],
    ["With Priya and Sam near me", { town: "near-me", eating: ["priya", "sam"] }],
    ["Priya fancies sushi", { eating: ["priya"], fancy: { food: "sushi" } }],
    ["Just me", { eating: [] }],
    [
      "Just me, a coffee in Headingley",
      { town: "Headingley", eating: [], fancy: { kind: "Coffee" } },
    ],
    ["We want a Thai curry", { fancy: { food: "thai" } }],
    ["Not Indian, a pizza", { fancy: { food: "pizza" } }],
    ["Anywhere but Indian, in Leeds", { town: "Leeds" }],
    ["For Sam’s birthday in York", { town: "York" }],
    ["Fish and chips please", { fancy: { food: "fish_and_chips" } }],
    [
      "A pub near Leeds station with Ana",
      { town: "Leeds", eating: ["ana"], fancy: { kind: "Pub or bar" } },
    ],
    ["We fancy sweets", { fancy: { kind: "Sweets and desserts" } }],
    ["Chocolate in York", { town: "York", fancy: { kind: "Sweets and desserts" } }],
    ["Some fudge", { fancy: { kind: "Sweets and desserts" } }],
    ["A dessert", { fancy: { kind: "Sweets and desserts" } }],
    ["Doughnuts please", { fancy: { kind: "Sweets and desserts" } }],
    ["No dessert, a pizza", { fancy: { food: "pizza" } }],
    ["Juice", { fancy: { kind: "Drinks" } }],
    ["A juice bar in York", { town: "York", fancy: { kind: "Drinks" } }],
    ["We want a smoothie", { fancy: { kind: "Drinks" } }],
    ["Bubble tea in York", { town: "York", fancy: { kind: "Drinks" } }],
    ["Cake", { fancy: { kind: "Bakery" } }],
    ["Chocolate cake", { fancy: { kind: "Bakery" } }],
    ["We fancy a drink", { fancy: { kind: "Pub or bar" } }],
    ["Drinks in York", { town: "York", fancy: { kind: "Pub or bar" } }],
    ["Ice cream", { fancy: { food: "ice_cream" } }],
  ])("%s", async (words, parts) => {
    const nothing = { town: undefined, eating: undefined, fancy: undefined, unclear: undefined };
    expect(await hear(words)).toEqual({ ...nothing, missed: [], ...parts });
  });

  it("says which names it doesn't know, and keeps the rest", async () => {
    expect(await hear("For me, Ana and Zoltan in Leeds")).toMatchObject({
      town: "Leeds",
      eating: ["ana"],
      missed: ["Zoltan"],
    });
    expect(await hear("Pizza in Narnia")).toMatchObject({
      town: undefined,
      fancy: { food: "pizza" },
      missed: ["Narnia"],
    });
    // Nobody is taken out because of a name it missed.
    expect(await hear("For me and Zoltan")).toMatchObject({
      eating: undefined,
      missed: ["Zoltan"],
    });
    expect(await hear("We fancy goulash")).toMatchObject({ fancy: undefined, missed: ["goulash"] });
  });

  it("doesn't choose between two people with the same name", async () => {
    const two = [...known, { id: "other", name: "Ana Reyes" }, { id: "third", name: "Sam Low" }];
    expect(await hear("With Sam", two)).toMatchObject({
      eating: undefined,
      unclear: { what: "person", name: "Sam" },
    });
    // Said in full, it is clear.
    expect(await hear("With Sam Low", two)).toMatchObject({
      eating: ["third"],
      unclear: undefined,
    });
  });

  it("finds nothing in other words", async () => {
    expect(await hear("Um, somewhere nice for tonight")).toEqual({ missed: [] });
  });
});

it("knows someone by any of their names, and asks only when two people share one", async () => {
  const names = (id: string, ...all: string[]) => all.map((name) => ({ id, name }));
  const ana = names("ana", "Ana", "Annie", "Ana Reed");
  expect((await hear("With Ana", ana)).eating).toEqual(["ana"]);
  expect((await hear("With Annie", ana)).eating).toEqual(["ana"]);
  const two = await hear("With Ana", [...ana, ...names("other", "Ana Lopez")]);
  expect(two.unclear ?? two.eating).toEqual(["ana"]);
  const both = [...names("one", "Ana Reed"), ...names("other", "Ana Lopez")];
  expect((await hear("With Ana", both)).unclear).toEqual({ what: "person", name: "Ana" });
});
