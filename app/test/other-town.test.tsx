import { loadSmallAreas } from "../src/areas";
import { otherTown } from "../src/other-town";
import { placesSaid } from "../src/phone-match";
import { townSaid } from "../src/spoken-town";
import { places, towns, traps } from "./fixtures/said-towns.json";
import { visits } from "./fixtures/spoken-visits.json";

const liverpool = { latitude: 53.411, longitude: -2.978 };
const manchester = { latitude: 53.481, longitude: -2.237 };
const said = (text: string | string[], around = liverpool) =>
  townSaid([text].flat(), around, ["Ana", "Lincoln", "Chester"]);
const areas = async (text: string | string[], around = liverpool) =>
  (await said(text, around))?.areas.map(({ name }) => name) ?? [];

beforeAll(loadSmallAreas);

describe("a town that was said", () => {
  it.each(towns as [string, string, string[]][])("%s", async (text, town, wanted) => {
    const found = (await said(text))!;
    expect(found.areas.map(({ name }) => name)).toEqual([town]);
    const isFirst = found.isSure || found.before[0] === "";
    const match = placesSaid(isFirst ? found.rest : found.before, places, { town });
    expect(match.sure ? match.places.map((index) => places[index]) : []).toEqual(wanted);
  });

  it("can be right in only one of the versions that were heard", async () => {
    expect(await areas(["Kiln House in man just her", "Kiln House in Manchester"])).toEqual([
      "Manchester",
    ]);
    expect(await areas(["Kiln House in Leads, a nine", "kiln house in leeds a nine"])).toEqual([
      "Leeds",
    ]);
  });

  it("is the bigger or the nearer of two with the same name, or both when it isn't clear", async () => {
    const newport = async (around?: typeof liverpool) =>
      (await said("Kiln House in Newport, a nine", around))?.areas.map(({ position }) =>
        position.latitude.toFixed(1),
      );
    expect(await newport()).toEqual(["51.6"]);
    // From the Isle of Wight, either could be meant.
    expect(await newport({ latitude: 50.72, longitude: -1.16 })).toEqual(["51.6", "50.7"]);
    expect(await areas("Kiln House in Whitchurch, Shropshire, a nine")).toHaveLength(1);
    expect(await areas("Kiln House in Whitchurch, a nine")).toHaveLength(2);
    expect(await areas("Kiln House in Didsbury, a nine", manchester)).toEqual(["Didsbury"]);
  });
});

describe("a name of a town that isn't where it was", () => {
  it.each(traps)("%s", async (text) => {
    const found = await said(text);
    expect(found?.isSure ? found.areas : []).toEqual([]);
    // One that only follows a name needs the same place in that town to count.
    expect(placesSaid(found?.before ?? [], places, { atEnd: true }).places).toEqual([]);
  });
});

it("leaves the visits that were tried before where they were", async () => {
  const moved = [];
  for (const { heard } of visits) if ((await said(heard))?.areas) moved.push(heard[1]);
  expect(moved).toEqual([expect.stringMatching(/^Somewhere in Soho/)]);
});

describe("a town on the way to a place nearby", () => {
  const nearby = ["Kiln House", "Pier Nine"];
  const goesTo = async (text: string) =>
    (await otherTown([text], nearby, [], manchester))?.said.areas[0]!.name;

  it("doesn't move the search", async () => {
    for (const text of [
      "we met in Stockport first and then got the train to Pier Nine",
      "we'd been shopping in Leeds and on the way home we went to Kiln House",
      "Kiln House with Ana and then we went to Leeds",
    ]) {
      expect([text, await goesTo(text)]).toEqual([text, undefined]);
    }
  });

  it("does when the place could be in that town", async () => {
    for (const text of [
      "Kiln House in Leeds, a nine",
      "we were in Leeds for the day and went to Kiln House",
      "Kiln House before the gig in Leeds",
      "Kiln House after we drove to Leeds",
      "met Ana in Leeds and got a cab to Kiln House",
      "met Ana in Leeds, we went to Kiln House. She's off to uni in York now",
      "met Ana in Stockport first then got the train to Kiln House in Leeds",
    ]) {
      expect([text, await goesTo(text)]).toEqual([text, "Leeds"]);
    }
  });
});

describe("finding one name among a whole town's", () => {
  const find = (text: string, names: string[]) => {
    const { sure, places: found } = placesSaid([text], names, { town: "Leeds" });
    return { sure, names: found.map((index) => names[index]) };
  };

  it("knows a place by the short name that people use", () => {
    expect(find("We went to Rosa's, a nine", ["Rosa's Pizza Napoletana", "Lupo"])).toEqual({
      sure: true,
      names: ["Rosa's Pizza Napoletana"],
    });
    expect(find("We went to Lupo", ["Rosa's", "Lupo Leeds"]).names).toEqual(["Lupo Leeds"]);
  });

  it("doesn't take part of a name for all of it", () => {
    expect(find("We went to Kiln House, a nine", ["Kiln", "Lupo"]).sure).toBe(false);
    expect(find("Smoke and Salt, a nine", ["Salt", "Lupo"]).sure).toBe(false);
    expect(find("Dukes Bakery, a nine", ["Dukes 92", "Lupo"]).sure).toBe(false);
  });

  it("finds nothing in what only describes a place or a meal", () => {
    const names = ["The Place", "Pizza", "The Restaurant", "Ramen", "Lunch", "Red Room", "Gyoza"];
    for (const text of [
      "I went to this place and had the gyoza",
      "We went to a nice little restaurant for lunch",
      "I had ramen, a nine",
      "Had pizza with Ana last night",
    ]) {
      expect(find(text, names)).toEqual({ sure: false, names: [] });
    }
  });

  it("asks when two were said", () => {
    const { sure, names } = find("Went to Green Fig, no, went to Pier Nine", [
      "Green Fig",
      "Pier Nine",
    ]);
    expect(sure).toBe(false);
    expect([...names].sort()).toEqual(["Green Fig", "Pier Nine"]);
  });

  it("stays quick and right among twenty thousand", () => {
    const parts = "Ba Ko Li Mu Sa Te Ro Ni Fe Da Pu Gi Zo Va".split(" ");
    const names = Array.from({ length: 20_000 }, (_, index) => {
      const [a, b, c, d] = [1, 14, 196, 2744].map((by) => parts[Math.floor(index / by) % 14]!);
      return `${a}${b}${c}${d}`.replace(
        /^(.)(.*)$/,
        (_all, first, rest) => first + rest.toLowerCase(),
      );
    });
    const { sure, names: found } = find("We went to Crooked Lantern, a nine", [
      ...names,
      "Crooked Lantern",
    ]);
    expect({ sure, found }).toEqual({ sure: true, found: ["Crooked Lantern"] });
  });
});
