import {
  checkNumbers,
  checkPlace,
  closestPlaces,
  dishMeant,
  dishNeedsCheck,
  findDay,
  findPlace,
  matchPeople,
  similar,
  soundOf,
} from "../src/phone-match";
import { regions, today, visits } from "./fixtures/spoken-visits.json";

const heardVisits = visits.map((visit) => {
  const { nearbyPlaces, diaryPeople } = regions[visit.region === 1 ? "1" : "2"];
  return { ...visit, places: nearbyPlaces, diary: diaryPeople };
});
const count = (test: (visit: (typeof heardVisits)[number]) => boolean) =>
  heardVisits.filter(test).length;

describe("on 118 spoken visits", () => {
  it("finds the place by sound, and hardly ever a wrong one", () => {
    const right = count(({ place, heard, places }) => findPlace(heard, places) === place);
    const none = count(({ heard, places }) => findPlace(heard, places) === null);
    expect(right).toBeGreaterThanOrEqual(101);
    expect(visits.length - right - none).toBeLessThanOrEqual(1);
  });

  it("offers the right place among the five closest", () => {
    const offered = count(({ place, heard, places }) =>
      closestPlaces(heard, places)
        .slice(0, 5)
        .some(({ name }) => name === place),
    );
    expect(offered).toBeGreaterThanOrEqual(112);
  });

  it("works out every day", () => {
    expect(count(({ day, heard }) => findDay(day, heard, today) === day)).toBe(visits.length);
  });

  it("matches the people, and marks each one that only sounded like it", () => {
    let missed = 0;
    let wrong = 0;
    for (const { people, heard, diary } of heardVisits) {
      const found = matchPeople(people, heard, diary).people;
      missed += people.filter((name) => !found.includes(name)).length;
      wrong += found.filter((name) => !people.includes(name)).length;
    }
    expect(missed).toBeLessThanOrEqual(1);
    expect(wrong).toBeLessThanOrEqual(2);
  });
});

it("hears the same name in different spellings", () => {
  for (const [a, b] of [
    ["Siobhan", "Shivaun"],
    ["Anna", "Ana"],
    ["Rosa’s", "Rosas"],
  ] as const) {
    expect(similar(soundOf(a), soundOf(b))).toBeGreaterThan(0.8);
  }
  expect(similar(soundOf("Pete"), soundOf("Magda"))).toBeLessThan(0.4);
  expect(similar("", soundOf("Pete"))).toBe(0);
});

it("takes the AI's place only when someone said something like it", () => {
  const places = ["Kiln House", "Momo Shack"];
  expect(checkPlace("kiln house", ["Kill house last night"], places)).toBe("Kiln House");
  expect(checkPlace("Momo Shack", ["Lovely dinner last night"], places)).toBeNull();
  expect(checkPlace("Somewhere else", ["Momo Shack for lunch"], places)).toBe("Momo Shack");
});

it("asks when two people in the diary fit what was heard", () => {
  const { people, check, asks } = matchPeople(
    ["Hannah"],
    ["dinner with Hannah"],
    ["Hanna", "Hana"],
  );
  expect(asks).toEqual([{ heard: "Hannah", could: ["Hanna", "Hana"] }]);
  expect(people).toEqual(["Hanna"]);
  expect(check).toEqual(["Hanna"]);
  // Said just as it is written, there is nothing to ask.
  expect(matchPeople(["Ana"], ["dinner with Ana"], ["Ana", "Hana"])).toEqual({
    people: ["Ana"],
    check: [],
    asks: [],
  });
});

it("adds a new name only where a name can stand", () => {
  expect(matchPeople(["Bonita"], ["the bonita was okay"], ["Pete"]).people).toEqual([]);
  expect(matchPeople(["Bonita"], ["lunch with bonita"], ["Pete"])).toEqual({
    people: ["Bonita"],
    check: ["Bonita"],
    asks: [],
  });
});

it("never takes someone from the words after a name", () => {
  const diary = ["Tariq", "Beth", "Ella", "Rosa"];
  const found = (words: string) => matchPeople(["Tariq"], [words], diary).people.sort();
  // "Beef" sounds much like "Beth".
  for (const words of [
    "The Copper Ladle yesterday with Tariq. Really enjoyed the beef stew.",
    "the copper ladle yesterday with tariq really enjoyed the beef stew",
    "Lunch with Tariq, who had the beef",
    "With Tariq. Beef was lovely.",
  ]) {
    expect(found(words)).toEqual(["Tariq"]);
  }
  // But anyone who was listed is found, with or without "and".
  expect(found("dinner with Tariq, Ella, Rosa")).toEqual(["Ella", "Rosa", "Tariq"]);
  expect(found("with Tariq and my friend Ella and Rosa")).toEqual(["Ella", "Rosa", "Tariq"]);
});

it("doesn't settle on a place when two were said", () => {
  const places = ["Green Fig", "Lemon Tree Kitchen", "Pier Nine"];
  const heard = ["Green Fig, sorry I mean Lemon Tree Kitchen, eight"];
  expect(findPlace(heard, places)).toBeNull();
  expect(checkPlace("Lemon Tree Kitchen", heard, places)).toBe("Lemon Tree Kitchen");
  expect(checkPlace(null, heard, places)).toBeNull();
  expect(findPlace(["Pho, no, Bao, a nine"], ["Pho", "Bao"])).toBeNull();
  expect(findPlace(["Green Fig, eight"], places)).toBe("Green Fig");
});

it("reads days from plain words", () => {
  const on = (words: string) => findDay(null, [words], "2026-12-26");
  expect(on("Bao last night")).toBe("2026-12-25");
  expect(on("The day before yesterday, Bao")).toBe("2026-12-24");
  expect(on("Bao the night before last")).toBe("2026-12-24");
  expect(on("Bao the Saturday before last")).toBe("2026-12-12");
  expect(on("Bao on Saturday")).toBe("2026-12-19");
  expect(on("Bao on the 3rd")).toBe("2026-12-03");
  expect(on("the Sunday roast was good")).toBeNull();
  expect(findDay("2027-01-01", ["Bao"], "2026-12-26")).toBeNull();
  expect(findDay("2026-12-01", ["Bao"], "2026-12-26")).toBe("2026-12-01");
});

it("leaves out numbers that can't be right", () => {
  expect(checkNumbers(11, -1)).toEqual({ score: null, price: null });
  expect(checkNumbers(8.55, 40)).toEqual({ score: 8.6, price: 40 });
  // "Sixteen pounds, seven" is heard as "£16.07".
  expect(checkNumbers(null, 16.07)).toEqual({ score: 7, price: 16 });
});

it("marks a dish that the AI or the phone is unsure of", () => {
  expect(dishNeedsCheck("Bhindi", [], ["the bhindi was alright"])).toBe(false);
  expect(dishNeedsCheck("Bhindi", ["bhindi"], ["the bhindi was alright"])).toBe(true);
  expect(dishNeedsCheck("Bhindi", [], ["the pizza was alright"])).toBe(true);
});

it("knows which dish on the form someone means", () => {
  const onForm = ["Chicken biryani", "Dal makhani", "Red wine"];
  expect(dishMeant("biryani", onForm)).toBe("Chicken biryani");
  expect(dishMeant("Daal makani", onForm)).toBe("Dal makhani");
  expect(dishMeant("White wine", onForm)).toBeUndefined();
  expect(dishMeant("biryani", ["Lamb biryani", "Chicken biryani"])).toBeUndefined();
  expect(dishMeant("Chicken korma", ["Chicken katsu"])).toBeUndefined();
});

describe("short names", () => {
  const places = ["Sapori Pasta Kitchen", "Sapori Thai Cafe", "Kiln House", "The Lamb"];
  const alone = places.slice(1).filter((name) => !name.startsWith("Sapori"));

  it("are enough while only one place nearby has them", () => {
    const heard = ["so we went to Sapori and it was good"];
    expect(findPlace(heard, [places[0]!, ...alone])).toBe(places[0]);
    expect(findPlace(heard, places)).toBeNull();
    // The AI may know from the food.
    expect(checkPlace(places[1]!, heard, places)).toBe(places[1]);
    expect(findPlace(["so we went to Sapori Thai and it was good"], places)).toBe(places[1]);
  });

  it("don't count for a place that they only talked about", () => {
    for (const text of [
      "we were going to go to Sapori but the queue was massive so we got chips",
      "honestly better than Sapori",
      "Sapori was shut so we went to a van instead",
      "we usually go to Sapori",
    ]) {
      expect(findPlace([text], [places[0]!, ...alone])).toBeNull();
    }
  });

  it("leave what could be somebody's own to the AI", () => {
    const near = ["Tom's Kitchen", "The Oven", "Old Mill Carvery", "Kiln House"];
    for (const text of [
      "It was Tom's birthday",
      "Tom's idea, honestly a nine",
      "we had dinner at Tom's",
      "straight from the oven",
      "we put it in the oven",
      "then we walked to the old mill",
    ]) {
      expect([text, findPlace([text], near)]).toEqual([text, null]);
    }
    expect(checkPlace("Tom's Kitchen", ["we had dinner at Tom's"], near)).toBe("Tom's Kitchen");
    expect(findPlace(["went to Kiln House for Tom's birthday"], near)).toBe("Kiln House");
    // Called only that, it is one unless something of hers comes next.
    expect(findPlace(["we went to Rosa's last night"], ["Rosa's"])).toBe("Rosa's");
    expect(findPlace(["it was Rosa's birthday"], ["Rosa's"])).toBeNull();
  });

  it("aren't found in towns or in food", () => {
    const isTown = (words: string) => words === "bristol";
    expect(findPlace(["so we went to Bristol and had a pie"], ["Bristol Bar"], isTown)).toBeNull();
    expect(findPlace(["went to the Bristol Bar"], ["Bristol Bar"], isTown)).toBe("Bristol Bar");
    expect(findPlace(["I had the lamb and it was lovely"], places)).toBeNull();
  });
});
