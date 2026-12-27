import {
  type Filled,
  type Learned,
  learnFrom,
  learnFromVisit,
  readLearned,
  withLearned,
} from "../src/learned-dishes";
import { saveSetting } from "../src/settings";

const said = (heard: string, name = heard, before: string[] = []): Filled => ({
  heard,
  name,
  before,
});
const bheri: Learned = { heard: "Bheri", meant: "Bhindi", isSure: false };
const dish = (name: string) => ({ name, rating: "loved" as const, check: false });

describe("what it learns", () => {
  it.each([
    ["Bheri", "Bhindi"],
    ["Dale makhani", "Dal makhani"],
    ["Chicken donna", "Chicken doner"],
    ["Fat house", "Fattoush"],
    ["Lamb cota", "Lamb kofta"],
  ])("%s that became %s", (heard, meant) => {
    expect(learnFrom([], [said(heard), said("Naan")], ["Naan", meant], [])).toEqual([
      { heard, meant, isSure: false },
    ]);
  });

  it.each([
    ["only removed", [said("Bheri")], []],
    ["kept", [said("Bheri")], ["Bheri"]],
    ["kept, with one like it added", [said("Bheri")], ["Bheri", "Bhindi"]],
    ["replaced by something unrelated", [said("Bheri")], ["Tiramisu"]],
    ["replaced by one of two that fit", [said("Bheri")], ["Bhindi", "Bhendi"]],
    ["one of two that fit", [said("Bheri"), said("Bheni")], ["Bhindi"]],
    ["replaced by one that was there already", [said("Bheri", "Bheri", ["Bhindi"])], ["Bhindi"]],
    ["replaced by another that voice filled in", [said("Bheri"), said("Bhindi")], ["Bhindi"]],
    ["told better", [said("Bheri")], ["Bheri fry"]],
    ["another dish with a word in common", [said("Zork bhuna")], ["Chicken bhuna"]],
    ["only spelled with other signs", [said("Bheri & rice")], ["bheri and rice"]],
  ])("nothing from a dish that was %s", (_, filled, saved) => {
    expect(learnFrom([], filled, saved, [])).toEqual([]);
  });

  it.each([
    ["Lamb", "Ham"],
    ["Samosa", "Mimosa"],
    ["Lamb biryani", "Ham biryani"],
    ["Tacos", "Nachos"],
    ["Lager", "Burger"],
    ["Coke", "Coffee"],
    ["Chaat", "Chapati"],
    ["Puri", "Paratha"],
    ["Mojito", "Mocha"],
    ["Stout", "Sprouts"],
    ["Kulfi", "Coffee"],
    ["Zork lager", "Burger"],
  ])("nothing when %s, an ordinary dish, became %s", (heard, meant) => {
    expect(learnFrom([], [said(heard)], [meant], [])).toEqual([]);
  });

  it("nothing about a dish that is in the diary", () => {
    expect(learnFrom([], [said("Bheri")], ["Bhindi"], ["bheri"])).toEqual([]);
  });

  it("the newest correction, without chains or loops", () => {
    const newer = learnFrom([bheri], [said("Bheri", "Bhindi")], ["Bhel puri"], []);
    expect(newer).toEqual([{ heard: "Bheri", meant: "Bhel puri", isSure: false }]);
    const back = learnFrom([bheri], [said("Bhindi")], ["Bheri"], []);
    expect(back.some(({ heard }) => heard === "Bheri")).toBe(false);
    const chain = [bheri, { heard: "Bhindi", meant: "Bharta", isSure: true }];
    expect(withLearned([dish("Bheri")], chain, [])[0]!.name).toBe("Bhindi");
  });

  it("that it was right once it is saved unchanged, and forgets it when it is undone", () => {
    const used = [said("Bheri", "Bhindi")];
    expect(learnFrom([bheri], used, ["Bhindi"], [])).toEqual([{ ...bheri, isSure: true }]);
    expect(learnFrom([bheri], used, ["Bheri"], [])).toEqual([]);
    // They didn't have it.
    expect(learnFrom([bheri], used, [], [])).toEqual([bheri]);
    // Typed, without voice.
    expect(learnFrom([bheri], [], ["Bheri"], [])).toEqual([]);
  });

  it("two hundred at most, and the oldest go first", () => {
    const many = Array.from({ length: 200 }, (_, index) => ({ ...bheri, heard: `Zork ${index}` }));
    const all = learnFrom(many, [said("Bheri")], ["Bhindi"], []);
    expect(all).toHaveLength(200);
    expect([all[0]!.heard, all.at(-1)]).toEqual(["Zork 1", bheri]);
  });
});

it("asks for the same first sound when they are only a little alike", () => {
  expect(learnFrom([], [said("Zorka")], ["Burka"], [])).toEqual([]);
  expect(learnFrom([], [said("Bheri")], ["Bhindi"], [])).toHaveLength(1);
});

describe("when it uses it", () => {
  it("keeps the rating, and marks it until it is sure", () => {
    expect(withLearned([dish("bheri")], [bheri], [])).toEqual([
      { name: "Bhindi", rating: "loved", check: true, heard: "bheri" },
    ]);
    expect(withLearned([dish("Bheri")], [{ ...bheri, isSure: true }], [])[0]!.check).toBe(false);
  });

  it("leaves a dish that they have had, one that was said with the other, and any other", () => {
    expect(withLearned([dish("Bheri")], [bheri], ["Bheri"])).toEqual([dish("Bheri")]);
    const both = [dish("Bheri"), dish("Bhindi")];
    expect(withLearned(both, [bheri], [])).toEqual(both);
    expect(withLearned([dish("Bheri fry")], [bheri], [])).toEqual([dish("Bheri fry")]);
  });
});

it("learns nothing without an account", () => {
  saveSetting("voice", "on");
  learnFromVisit([said("Bheri")], ["Bhindi"], []);
  expect(readLearned()).toEqual([]);
});
