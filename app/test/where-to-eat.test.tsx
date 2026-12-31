import { reasonFor } from "../src/eat-words";
import { foodsOf } from "../src/food-kinds";
import type { SharedList } from "../src/lists";
import { type Kind, type Place, samePlace, type Visit, type Want } from "../src/places";
import type { Food, PlaceRow, Replaced } from "../src/squares";
import {
  type Asked,
  fanciesHere,
  findIdeas,
  replacementsIn,
  type Shared,
  sharedIn,
  sharersIn,
  withSomewhereNew,
} from "../src/where-to-eat";

const here = { latitude: 53.7974, longitude: -1.5438 };
const today = "2026-12-27";
/** So many metres north of here. */
const north = (metres: number) => ({ ...here, latitude: here.latitude + metres / 111_195 });
const info = (name: string, metres: number, kind: Kind = "Restaurant") => ({
  name,
  kind,
  overtureId: `uk-${name}`,
  address: `1 ${name} Road, Leeds`,
  position: north(metres),
});
type Extra = Partial<Pick<Visit, "dishes" | "dishRatings" | "people" | "visitedOn">>;
const visit = (score: number, extra: Extra = {}): Visit => ({
  id: String(Math.random()),
  visitedOn: "2026-12-20",
  score,
  dishes: [],
  dishRatings: [],
  people: [],
  noteShared: false,
  photos: [],
  lists: [],
  ...extra,
});
function been(name: string, metres: number, visits: Visit[], kind?: Kind): Place {
  const total = visits.reduce((sum, { score }) => sum + score, 0);
  return {
    ...info(name, metres, kind),
    id: `my-${name}`,
    sharesName: false,
    score: Math.round((total / visits.length) * 10) / 10,
    visits: visits as Place["visits"],
  };
}
const want = (name: string, metres: number): Want => ({
  ...info(name, metres),
  id: `my-${name}`,
  sharesName: false,
  lists: [],
});
let entries = 0;
const shares = (personId: string, name: string, metres: number, score?: number): Shared => ({
  id: `entry-${++entries}`,
  personId,
  listId: "list",
  addedAt: 1,
  place: info(name, metres),
  ...(score !== undefined && {
    visit: { visitedOn: "2026-12-01", score, dishes: [], photos: [] },
  }),
  comments: [],
  reactions: [],
});
const row = (name: string, metres: number, food?: Food, kind: Kind = "Restaurant"): PlaceRow => [
  `uk-${name}`,
  name,
  kind,
  `1 ${name} Road, Leeds`,
  here.longitude,
  north(metres).latitude,
  0.9,
  food,
];
const names: Record<string, string> = { ana: "Ana", sam: "Sam", tom: "Tom" };
const ideas = (asked: Partial<Asked>) =>
  findIdeas({
    here,
    metres: 3000,
    places: [],
    wants: [],
    shared: [],
    eating: [],
    rows: [],
    ...asked,
  });
const lines = (asked: Partial<Asked>) =>
  ideas(asked).map(
    (idea) =>
      `${idea.place.name} ${idea.score?.value ?? "-"}: ${reasonFor(idea, (id) => names[id]!, today)}`,
  );
const ramenFan = [
  been("Broth One", 9000, [visit(9, { dishes: ["Miso ramen"] })]),
  been("Broth Two", 9000, [visit(8, { dishes: ["Tonkotsu ramen"] })]),
];

describe("the order", () => {
  it("has the highest score first, whoever's it is, and says whose", () => {
    expect(
      lines({
        places: [been("Mine", 300, [visit(8)])],
        shared: [
          shares("ana", "Mine", 300, 10),
          shares("ana", "Theirs", 400, 9),
          shares("sam", "Theirs", 400, 8),
          shares("ana", "Hers", 500, 8.2),
        ],
        wants: [want("Hers", 500), want("Wanted", 100)],
      }),
    ).toEqual([
      "Theirs 8.5: Ana gave it 9 and Sam gave it 8.",
      "Hers 8.2: Ana gave it 8.2, and you want to try it.",
      "Mine 8: You gave it 8.",
      "Wanted -: You want to try it.",
    ]);
  });

  it("says how many people you share with gave it a score, when they are too many to name", () => {
    const shared = ["ana", "sam", "tom", "pri"].map((who, at) =>
      shares(who, "Theirs", 400, 6 + at),
    );
    expect(lines({ shared })).toEqual(["Theirs 7.5: The average from 4 people you share with."]);
  });

  it("puts places that nobody scored after them, and then kinds they like", () => {
    expect(
      lines({
        places: [been("Mine", 300, [visit(7)]), ...ramenFan],
        wants: [want("Wanted", 100)],
        rows: [row("Noodle Yard", 600, "ramen"), row("Grill", 10, "greek")],
      }),
    ).toEqual([
      "Mine 7: You gave it 7.",
      "Wanted -: You want to try it.",
      "Noodle Yard -: You like ramen. We don’t know of a score yet.",
    ]);
  });

  it("has somewhere new in every three, in the order of their scores", () => {
    const places = [9.9, 9.8, 9.7, 9.6, 9.5].map((score, at) =>
      been(`Mine ${at}`, 300, [visit(score)]),
    );
    const shared = [shares("ana", "Low", 100, 7), shares("ana", "High", 200, 8)];
    const found = ideas({ places, shared });
    expect(found.map(({ place }) => place.name)).toEqual([
      "Mine 0",
      "Mine 1",
      "High",
      "Mine 2",
      "Mine 3",
      "Low",
      "Mine 4",
    ]);
    expect(ideas({ places })).toHaveLength(5);
  });

  it("keeps every idea once", () => {
    const some = [1, 0, 0, 0, 1, 1, 0, 0].map((isNew, id) => ({ id, isNew: isNew === 1 }));
    expect(
      withSomewhereNew(some)
        .map(({ id }) => id)
        .sort(),
    ).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("what is never an idea", () => {
  it("is a place with a low score, from any of them", () => {
    const rows = ["Mine", "Hers", "Sorry"].map((name) => row(name, 300, "ramen"));
    expect(
      lines({
        places: [
          ...ramenFan,
          been("Mine", 300, [visit(5.9)]),
          // Fine on the whole, but not the last time.
          been("Sorry", 300, [visit(3), visit(10), visit(10)]),
        ],
        shared: [shares("ana", "Hers", 300, 5), shares("ana", "Mine", 300, 10)],
        wants: [want("Hers", 300)],
        rows,
      }),
    ).toEqual([]);
  });

  it("is a place where every dish they rated was “Not again”", () => {
    const dishRatings = [{ dish: "Soup", rating: "not-again" as const }];
    const place = been("Mine", 300, [visit(8, { dishes: ["Soup"], dishRatings })]);
    expect(ideas({ places: [place] })).toEqual([]);
  });

  it("is one that somebody eating scored low, however good the average", () => {
    const places = [been("Mine", 300, [visit(10)])];
    const shared = [shares("ana", "Mine", 300, 4)];
    expect(ideas({ places, shared, eating: ["ana"] })).toEqual([]);
    expect(ideas({ places, shared })).toHaveLength(1);
  });

  it("is a kind of food that they never eat", () => {
    const asked = {
      taste: { loves: ["steak"], notKeen: [], neverEats: ["meat", "fish", "shellfish"] },
      shared: [
        shares("ana", "Oak Steakhouse", 100, 9),
        shares("ana", "Thai Corner", 100, 8),
        shares("ana", "Burger Barn", 100, 7),
      ],
      rows: [row("Rump", 100, "steak")],
    };
    expect(ideas(asked).map(({ place }) => place.name)).toEqual(["Thai Corner", "Burger Barn"]);
    expect(fanciesHere({ here, metres: 3000, places: [], wants: [], ...asked })).not.toContainEqual(
      { food: "steak" },
    );
  });

  it("is too far away, or has no place on the map", () => {
    const nowhere = { ...been("Somewhere", 0, [visit(9)]), position: undefined };
    expect(ideas({ places: [been("Far", 3100, [visit(9)]), nowhere] })).toEqual([]);
  });
});

describe("what someone likes", () => {
  const noodles = [row("Noodle Yard", 600, "ramen")];
  const likes = (asked: Partial<Asked>) => lines({ rows: noodles, ...asked });

  it("takes more than one visit, and more good ones than bad", () => {
    expect(likes({ places: ramenFan.slice(0, 1) })).toEqual([]);
    expect(likes({ places: ramenFan })).toHaveLength(1);
    const poor = been("Bad Broth", 9000, [
      visit(3, { dishes: ["Ramen"] }),
      visit(4, { dishes: ["Ramen"] }),
    ]);
    expect(likes({ places: [...ramenFan, poor] })).toEqual([]);
  });

  it("counts a loved dish, and what they said themselves", () => {
    const loved = { dishes: ["Ramen"], dishRatings: [{ dish: "Ramen", rating: "loved" as const }] };
    const love = "Noodle Yard -: You love ramen. We don’t know of a score yet.";
    expect(likes({ places: [been("Broth", 9000, [visit(7, loved), visit(7, loved)])] })).toEqual([
      love,
    ]);
    expect(likes({ taste: { loves: ["ramen"], notKeen: [], neverEats: [] } })).toEqual([love]);
    expect(
      likes({ places: ramenFan, taste: { loves: [], notKeen: ["ramen"], neverEats: [] } }),
    ).toEqual([]);
  });

  it("isn't needed for a kind they picked", () => {
    expect(likes({ fancy: { food: "ramen" } })).toEqual([
      "Noodle Yard -: We don’t know of a score yet.",
    ]);
    expect(likes({ fancy: { food: "thai" } })).toEqual([]);
  });

  it("calls it what they had or said", () => {
    const line = (words: string) => `Noodle Yard -: You ${words}. We don’t know of a score yet.`;
    expect(likes({ taste: { loves: ["Noodles"], notKeen: [], neverEats: [] } })).toEqual([
      line("love noodles"),
    ]);
    // The files say only that these have one or the other.
    const places = ["Wok A", "Wok B"].map((name) => been(name, 900, [visit(8)]));
    const rows = [...noodles, row("Wok A", 900, "ramen"), row("Wok B", 900, "ramen")];
    expect(likes({ places, rows })).toContain(line("like ramen and noodles"));
  });

  it("finds a narrower kind under a wider one, with its own name", () => {
    const rows = [
      ...noodles,
      row("Roll House", 700, "sushi"),
      row("Izakaya One", 800, "japanese"),
      row("Tapas Bar", 100, "tapas"),
    ];
    const found = ideas({ rows, fancy: { food: "japanese" } });
    expect(found.map(({ fancy }) => fancy)).toEqual([
      { food: "ramen" },
      { food: "sushi" },
      { food: "japanese" },
    ]);
    expect(ideas({ rows, fancy: { food: "sushi" } })).toHaveLength(1);
    const around = { here, metres: 3000, places: [], wants: [], shared: [] };
    expect(fanciesHere({ ...around, rows: rows.slice(0, 2) })).toContainEqual({ food: "japanese" });
    expect(fanciesHere({ ...around, rows: rows.slice(3) })).not.toContainEqual({ food: "spanish" });
    const never = { loves: [], notKeen: [], neverEats: ["Japanese food"] };
    expect(ideas({ rows, fancy: { food: "sushi" }, taste: never })).toEqual([]);
  });

  it("keeps a place of theirs with no known food only for a dish they had there", () => {
    const places = [
      been("Corner", 300, [visit(8, { dishes: ["Miso ramen"] })]),
      been("Unknown", 300, [visit(9, { dishes: ["Soup"] })]),
      been("The Swan", 300, [visit(9, { dishes: ["Ramen"] })], "Pub or bar"),
    ];
    expect(ideas({ places, fancy: { food: "ramen" } }).map(({ place }) => place.name)).toEqual([
      "Corner",
    ]);
  });

  it("copes with a food that this version doesn't know", () => {
    const odd: PlaceRow = [...row("Odd Place", 100)];
    odd[7] = "klingon";
    expect(ideas({ rows: [odd], shared: [shares("ana", "Odd Place", 100, 9)] })).toMatchObject([
      { fancy: { kind: "Restaurant" } },
    ]);
  });

  it("works with files from before kinds of food", () => {
    expect(
      likes({ places: ramenFan, rows: [row("Tokyo Ramen", 50), row("Corner", 50)] }),
    ).toHaveLength(1);
  });
});

describe("a group", () => {
  it("has the average of those who scored it, and says for whom it is new", () => {
    expect(
      lines({
        eating: ["ana", "sam"],
        places: [been("Spice House", 300, [visit(9)]), been("Corner Curry", 300, [visit(8)])],
        shared: [
          shares("ana", "Corner Curry", 300, 9),
          shares("tom", "Corner Curry", 300, 1),
          shares("sam", "Saffron Room", 300),
          shares("tom", "Toms", 300, 7),
        ],
        wants: [want("Saffron Room", 300)],
      }),
    ).toEqual([
      "Spice House 9: You gave it 9. New for Ana and Sam.",
      "Corner Curry 8.5: You gave it 8 and Ana gave it 9. New for Sam.",
      "Toms 7: Tom gave it 7.",
      "Saffron Room -: You and Sam both want to try it.",
    ]);
  });

  it("isn't new for someone your diary says was there, by any name they have in it", () => {
    expect(
      lines({
        eating: ["ana", "sam"],
        diaryNames: new Map([["ana", ["Ana", "Annie"]]]),
        places: [
          been("Spice House", 300, [visit(9), visit(9, { people: ["annie "] })]),
          been("Corner Curry", 300, [visit(8, { people: ["Tom"] })]),
        ],
      }),
    ).toEqual([
      "Spice House 9: You gave it 9. New for Sam.",
      "Corner Curry 8: You gave it 8. New for Ana and Sam.",
    ]);
  });

  it("says who likes a kind, the most of them first", () => {
    const ate = (who: string, dish: string) => {
      const entry = shares(who, `Far ${dish}`, 9000, 9);
      return { ...entry, visit: { ...entry.visit!, dishes: [dish] } };
    };
    expect(
      lines({
        eating: ["ana", "sam"],
        places: ramenFan,
        shared: [
          ate("ana", "Ramen"),
          ate("ana", "Black ramen"),
          ate("sam", "Ramen"),
          ate("sam", "White ramen"),
          ate("sam", "Pizza"),
          ate("sam", "Pizza bianca"),
        ],
        rows: [row("Pizza Place", 10, "pizza"), row("Noodle Yard", 600, "ramen")],
      }),
    ).toEqual([
      "Noodle Yard -: You all like ramen. We don’t know of a score yet.",
      "Pizza Place -: Sam likes pizza. We don’t know of a score yet.",
    ]);
  });
});

describe("the words", () => {
  const mine = (visits: Visit[]) => lines({ places: [been("Mine", 300, visits)] })[0];
  it("say how long ago it was, or which dish they loved", () => {
    const loved = {
      dishes: ["Cardamom bun"],
      dishRatings: [{ dish: "Cardamom bun", rating: "loved" as const }],
    };
    expect(mine([visit(8, loved)])).toBe("Mine 8: You gave it 8, and loved the cardamom bun.");
    expect(mine([visit(9, { visitedOn: "2026-06-11" })])).toBe(
      "Mine 9: You gave it 9, and haven’t been since June.",
    );
    expect(mine([visit(9, { visitedOn: "2025-06-11" })])).toBe(
      "Mine 9: You gave it 9, and haven’t been since June 2025.",
    );
    expect(mine([visit(9), visit(8)])).toBe("Mine 8.5: You gave it 8.5 on average.");
  });

  it("tell a Thai curry from an Indian one", () => {
    expect(foodsOf("Lamb curry")).toEqual(["indian"]);
    expect(foodsOf("Thai green curry")).toEqual(["thai"]);
    expect(foodsOf("Katsu curry")).toEqual(["japanese"]);
    expect(foodsOf("Chicken pie")).toEqual([]);
  });
});

describe("scores that someone shares", () => {
  const gave = (personId: string, name: string, score: number) => ({
    personId,
    overtureId: `uk-${name}`,
    score,
  });
  const rows = [row("Olive Room", 300, "italian"), row("Broth Bar", 400, "ramen")];

  it("count without a list, with the place's name from the files", () => {
    expect(
      lines({
        eating: ["ana"],
        rows,
        places: [been("Broth Bar", 400, [visit(8)])],
        averages: [gave("ana", "Olive Room", 9), gave("ana", "Broth Bar", 7)],
      }),
    ).toEqual([
      "Olive Room 9: Ana gave it 9. New for you.",
      "Broth Bar 7.5: You gave it 8 and Ana gave it 7.",
    ]);
  });

  it("count once for each person, before what is in a list", () => {
    expect(
      lines({
        rows,
        shared: [shares("ana", "Olive Room", 300, 6), shares("sam", "Olive Room", 300, 8)],
        averages: [gave("ana", "Olive Room", 9)],
      })[0],
    ).toBe("Olive Room 8.5: Ana gave it 9 and Sam gave it 8.");
  });

  it("keep a place away when one of those eating wouldn't go back", () => {
    const asked = { rows, places: [been("Broth Bar", 400, [visit(10)])] };
    const averages = [gave("ana", "Broth Bar", 5)];
    expect(lines({ ...asked, averages, eating: ["ana"] }).join()).not.toContain("Broth Bar");
    expect(lines({ ...asked, averages }).join()).toContain("Broth Bar 10: You gave it 10");
  });

  it("are left out for a place that the phone doesn't know", () => {
    expect(ideas({ rows: [], averages: [gave("ana", "Gone", 9)] })).toEqual([]);
  });

  it("say what someone likes", () => {
    const three = [
      row("One", 200, "ramen"),
      row("Two", 9000, "ramen"),
      row("Three", 9000, "ramen"),
    ];
    expect(
      lines({
        rows: three,
        eating: ["ana"],
        averages: [gave("ana", "Two", 9), gave("ana", "Three", 9)],
      }),
    ).toEqual(["One -: Ana likes ramen and noodles. We don’t know of a score yet."]);
  });
});

it("lets someone be picked for a list, for scores, or for both, once each", () => {
  const list = {
    id: "l1",
    name: "Fridays",
    audience: "people",
    ownerId: "me",
    news: 0,
    people: ["me", "ana", "tom"].map((id) => ({ id, name: id, photo: null, joined: true })),
  } as SharedList;
  const ana = { id: "ana", name: "Ana Reed", photo: null, names: ["Ana", "Annie"] };
  const pri = { id: "pri", name: "Priya", photo: null, names: [] };
  expect(
    sharersIn([list], "me", [ana, pri] as never).map(({ person, lists, hasScores }) => [
      person.id,
      person.name,
      lists,
      hasScores,
    ]),
  ).toEqual([
    ["ana", "Ana", 1, true],
    ["pri", "Priya", 0, true],
    ["tom", "tom", 1, false],
  ]);
});

it("offers the kinds that are here, with the liked ones near the start", () => {
  const rows = [
    row("A", 10, "greek"),
    row("B", 20, "greek"),
    row("C", 30, "ramen"),
    row("D", 30, "pizza"),
    row("E", 9000, "thai"),
  ];
  const found = fanciesHere({
    here,
    metres: 3000,
    places: ramenFan,
    wants: [],
    shared: [shares("ana", "Tandoori Nights", 50, 9)],
    rows,
  });
  expect(found.map((one) => ("food" in one ? one.food : one.kind))).toEqual([
    "Coffee",
    "ramen",
    "greek",
    "pizza",
    "Restaurant",
    "Pub or bar",
    "Bakery",
    "Sweets and desserts",
    "Drinks",
    "Takeaway",
    "indian",
  ]);
});

describe("sweets and desserts", () => {
  const nearby = { here, metres: 3000, places: [], wants: [], shared: [] };
  const picked = { kind: "Sweets and desserts" } as const;
  // As the place files have it: an older kind, and the exact one at the end.
  const sweets = row("Test Sweets", 20, undefined, "Bakery");
  sweets[8] = picked.kind;
  const rows = [
    row("Test Parlour", 10, "desserts", "Bakery"),
    sweets,
    row("Test Ices", 30, "ice_cream"),
    row("Test Buns", 40, undefined, "Bakery"),
  ];
  const found = (more: object) =>
    findIdeas({ ...nearby, eating: [], rows, ...more })
      .map(({ place }) => place.name)
      .sort();

  it("are one choice, not a kind of place and a food", () => {
    const choices = fanciesHere({ ...nearby, rows });
    expect(choices).toContainEqual(picked);
    expect(choices).toContainEqual({ food: "ice_cream" });
    expect(choices).not.toContainEqual({ food: "desserts" });
  });

  it("are found by that choice, however the place files say it", () => {
    expect(found({ fancy: picked })).toEqual(["Test Parlour", "Test Sweets"]);
    const mine = been("Test Waffles", 50, [visit(9)]);
    expect(found({ fancy: picked, places: [mine] })).toContain("Test Waffles");
  });

  it("are still offered to someone who liked desserts before", () => {
    const places = [1, 2].map((one) => been(`Dessert Place ${one}`, 90_000, [visit(9)]));
    expect(found({ places })).toEqual(["Test Parlour"]);
  });

  it("are left out for someone who never eats desserts", () => {
    const taste = { loves: [], notKeen: [], neverEats: ["Desserts"] };
    expect(found({ fancy: picked, taste })).toEqual([]);
  });
});

it("counts only people who joined a list that is shared, and each thing once", () => {
  const member = (id: string, joined = true) => ({
    id,
    name: names[id] ?? "Me",
    photo: null,
    joined,
  });
  const list = (id: string, audience: SharedList["audience"], ids: string[]): SharedList => ({
    id,
    name: id,
    audience,
    ownerId: "me",
    news: 0,
    people: [member("me"), ...ids.map((one) => member(one)), member("tom", false)],
  });
  const lists = [
    list("a", "people", ["sam", "ana"]),
    list("b", "public", ["ana"]),
    list("c", "me", ["ana"]),
  ];
  const sharers = sharersIn(lists, "me");
  expect(sharers.map(({ person, lists: count }) => [person.name, count])).toEqual([
    ["Ana", 2],
    ["Sam", 1],
  ]);
  const { listId: _, ...one } = shares("ana", "X", 1, 9);
  const others = [one, { ...one, personId: "tom" }, { ...one, personId: "me" }];
  expect(sharedIn(lists, sharers, () => ({ entries: others }), new Map())).toHaveLength(1);
});

it("is quick with a very large diary", () => {
  const dishes = ["Ramen", "Lamb biryani", "Flat white", "Pizza", "Soup"];
  const places = Array.from({ length: 1350 }, (_, at) =>
    been(
      `Place ${at}`,
      at * 2,
      Array.from({ length: 4 }, (__, one) =>
        visit(6 + ((at + one) % 5), { dishes: [dishes[(at + one) % 5]!] }),
      ),
    ),
  );
  const foods: Food[] = ["ramen", "indian", "pizza", "thai"];
  const rows = Array.from({ length: 12_000 }, (_, at) => row(`Real ${at}`, at / 4, foods[at % 9]));
  const from = performance.now();
  expect(ideas({ places, rows }).length).toBeGreaterThan(1000);
  const took = performance.now() - from;
  // Far more than it takes, so that a busy computer passes too.
  expect(took).toBeLessThan(1500);
});

describe("a place that the files list twice", () => {
  const listed = (id: string, name: string, metres: number, address: string, sure = 0.9) => {
    const one = row(name, metres, "italian");
    [one[0], one[3], one[6]] = [id, address, sure];
    return one;
  };
  const found = (rows: PlaceRow[], asked: Partial<Asked> = {}) =>
    ideas({ rows, fancy: { food: "italian" }, ...asked }).map(({ key }) => key);

  it("shows once, although the street is written differently and the pins are apart", () => {
    expect(
      found([
        listed("far", "The Olive Link", 700, "12-14 Mill Street, Leeds"),
        listed("near", "Olive Link", 120, "12-14 Mill St, Leeds"),
      ]),
    ).toEqual(["place:near"]);
  });

  it("shows the entry that is surer", () => {
    expect(
      found([
        listed("near", "Olive Link", 120, "TBC, 8 Mill Lane, Leeds", 0.6),
        listed("sure", "Olive Link", 300, "8 Mill Ln, Leeds", 1),
      ]),
    ).toEqual(["place:sure"]);
  });

  it("shows every branch of a chain", () => {
    expect(
      found([
        listed("a", "Olive Link", 100, "8 West Street, Leeds"),
        listed("b", "Olive Link", 200, "9 West Street, Leeds"),
        listed("c", "Olive Link", 300, "8 East Street, Leeds"),
        listed("d", "Olive Link", 400, "Unit 1, North Retail Park, Leeds"),
        listed("e", "Olive Link", 500, "Unit 1, South Retail Park, Leeds"),
        listed("f", "Olive Link", 600, "West Street, Leeds"),
        listed("g", "Olive Link", 700, "West Street, Leeds"),
        listed("h", "Olive Link", 2500, "8 West Street, Morley"),
      ]),
    ).toHaveLength(8);
  });

  it("doesn’t come back as new, or at all when they didn’t like it", () => {
    const rows = [listed("twin", "Olive Link", 300, "1 Olive Link Rd, Leeds")];
    const mine = (score: number) => ({ places: [been("Olive Link", 100, [visit(score)])] });
    expect(found(rows, mine(8))).toHaveLength(0);
    expect(ideas({ rows, ...mine(8) }).map(({ savedId }) => savedId)).toEqual(["my-Olive Link"]);
    expect(ideas({ rows, fancy: { kind: "Restaurant" }, ...mine(3) })).toEqual([]);
  });
});

describe("a place that replaced another entry in the files", () => {
  const replacing = (
    name: string,
    metres: number,
    old: string | string[],
    food?: Food,
  ): PlaceRow => {
    const [id, called, kind, address, longitude, latitude, sure] = row(name, metres);
    const gone = [old].flat().map((one): Replaced => [`uk-${one}`, longitude, latitude]);
    return [id, called, kind, address, longitude, latitude, sure, food, null, null, gone];
  };
  const gave = (personId: string, name: string, score?: number) => ({
    personId,
    overtureId: `uk-${name}`,
    score,
  });
  const rows = [replacing("New", 300, "Old")];
  const scores = (asked: Partial<Asked>) =>
    ideas({ rows, ...asked }).map(({ place, score }) => [place.name, score?.value, score?.people]);

  it("gets what a friend gave the old ID", () => {
    expect(scores({ averages: [gave("ana", "Old", 9)] })).toEqual([["New", 9, 1]]);
    const [idea] = ideas({ rows, shared: [shares("ana", "Old", 300, 9)] });
    expect(idea).toMatchObject({
      key: "place:uk-New",
      place: { name: "New" },
      score: { value: 9 },
    });
    expect(idea!.shared).toHaveLength(1);
  });

  it("never adds up what people gave different IDs", () => {
    const both = [gave("ana", "Old", 10), gave("sam", "New", 8)];
    expect(scores({ averages: both })).toEqual([["New", 8, 1]]);
    expect(scores({ averages: both, eating: ["ana", "sam"] })).toEqual([["New", 8, 1]]);
    // What is in a list is no different.
    expect(
      scores({ shared: [shares("ana", "Old", 300, 10)], averages: [gave("sam", "New", 8)] }),
    ).toEqual([["New", 8, 1]]);
  });

  it("has two people's scores of one ID, and the first old one with any", () => {
    const three = [replacing("New", 300, ["Older", "Old"])];
    expect(
      scores({
        rows: three,
        averages: [gave("ana", "Old", 10), gave("sam", "Older", 7), gave("tom", "Older", 8)],
      }),
    ).toEqual([["New", 7.5, 2]]);
    expect(scores({ rows: three, averages: [gave("ana", "Old", 10)] })).toEqual([["New", 10, 1]]);
  });

  it("takes what one person gave the new ID when they gave two", () => {
    const two = [gave("ana", "Old", 9), gave("ana", "New", 7)];
    expect(scores({ averages: two })).toEqual([["New", 7, 1]]);
    expect(scores({ averages: [...two].reverse() })).toEqual([["New", 7, 1]]);
  });

  it("always counts yours, whichever ID it is under", () => {
    expect(
      scores({
        places: [been("Old", 300, [visit(8)])],
        averages: [gave("ana", "New", 9)],
        eating: ["ana"],
      }),
    ).toEqual([["Old", 8.5, 2]]);
  });

  it("stays away when someone eating disliked it under the old ID", () => {
    const averages = [gave("ana", "Old", 3), gave("sam", "New", 9)];
    expect(scores({ averages, eating: ["ana", "sam"] })).toEqual([]);
    expect(scores({ averages, eating: ["sam"] })).toEqual([["New", 9, 1]]);
  });

  it("isn't new for someone eating who was there under the old ID", () => {
    const averages = [gave("ana", "Old", 8), gave("sam", "New", 9)];
    expect(ideas({ rows, averages, eating: ["ana", "sam"] })[0]!.newFor).toEqual(["you"]);
  });

  it("is yours once, with your name for it and your visits", () => {
    const mine = been("Old", 280, [visit(8), visit(9)]);
    const found = ideas({
      rows,
      places: [mine],
      averages: [gave("ana", "New", 9)],
      fancy: { kind: "Restaurant" },
    });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      place: { name: "Old", overtureId: "uk-Old", position: mine.position },
      savedId: "my-Old",
      visits: 2,
      isNew: false,
      score: { value: 8.5, from: "you" },
    });
  });

  it("isn't offered as somewhere new, or as unscored when you want to try it", () => {
    const fancy = { kind: "Restaurant" as const };
    const wanted = ideas({ rows, fancy, wants: [want("Old", 300)] });
    expect(wanted.map(({ savedId, wantedBy }) => [savedId, wantedBy])).toEqual([
      ["my-Old", ["you"]],
    ]);
    expect(ideas({ rows, fancy, places: [been("Old", 300, [visit(3)])] })).toEqual([]);
    // Yours is just out of reach, and the new one just within it.
    const edge = [replacing("New", 2990, "Old")];
    const mine = { places: [been("Old", 3010, [visit(8)])] };
    const averages = [gave("ana", "New", 9)];
    expect(ideas({ rows: edge, fancy, averages, ...mine })).toEqual([]);
  });

  it("still shows what a friend gave it when yours has no pin, as before", () => {
    const nowhere = { ...been("Old", 300, [visit(8)]), position: undefined };
    const shared = [shares("ana", "Old", 300, 9)];
    expect(scores({ places: [nowhere], shared })).toEqual([["New", 9, 1]]);
    const averages = [gave("ana", "New", 9)];
    expect(scores({ places: [nowhere], averages })).toEqual([["New", 9, 1]]);
  });

  it("starts a visit from the idea at the entry that you saved", () => {
    const [idea] = ideas({ rows, averages: [gave("ana", "Old", 9)] });
    expect(samePlace(idea!.place, info("Old", 300))).toBe(true);
  });

  it("leaves two that you saved apart, and gathers nothing for them", () => {
    const places = [been("Old", 300, [visit(8)]), been("New", 300, [visit(7)])];
    const averages = [gave("ana", "Old", 10), gave("sam", "New", 9)];
    const eating = ["ana", "sam"];
    expect(scores({ places, averages, eating }).sort()).toEqual([
      ["New", 8, 2],
      ["Old", 9, 2],
    ]);
    expect(replacementsIn(rows, places)).toEqual(new Map());
    expect(replacementsIn(rows, places.slice(0, 1))).toEqual(new Map([["uk-Old", "uk-New"]]));
    // Two old ones that you saved, while the new one is nowhere in the diary.
    const three = [replacing("New", 300, ["Old", "Older"])];
    const old = [been("Old", 300, [visit(8)]), been("Older", 300, [visit(7)])];
    expect(
      ideas({ rows: three, places: old, fancy: { kind: "Restaurant" } }).map(({ key }) => key),
    ).toEqual(["place:uk-Old", "place:uk-Older"]);
  });

  describe("keeps a hidden score hidden", () => {
    const isHiddenAt = (name: string) => (person: string, id: string) =>
      person === "ana" && id === `uk-${name}`;
    const averages = [gave("ana", "Old", 9)];

    it("when it moves to the new place", () => {
      const isHidden = isHiddenAt("New");
      const asked = { averages, isHidden, eating: ["ana"], wants: [want("New", 300)] };
      const [idea] = ideas({ rows, ...asked });
      expect(idea!.score).toBeUndefined();
      expect(idea!.newFor).toEqual(["you"]);
      expect(ideas({ rows, averages, isHidden })).toEqual([]);
    });

    it("whichever of its IDs it is hidden at", () => {
      const three = [replacing("New", 300, ["Old", "Older"])];
      for (const name of ["New", "Old", "Older"])
        for (const under of ["New", "Old", "Older"])
          expect(
            ideas({ rows: three, averages: [gave("ana", under, 9)], isHidden: isHiddenAt(name) }),
          ).toEqual([]);
    });

    it("when you saved both entries", () => {
      const places = [been("Old", 300, [visit(8)]), been("New", 300, [visit(8)])];
      const asked = { rows, places, averages, eating: ["ana"], isHidden: isHiddenAt("New") };
      expect(ideas(asked).map(({ score }) => score?.value)).toEqual([8, 8]);
    });

    it("also when a low one would keep the place away, or show what they like", () => {
      const low = [gave("ana", "Old", 2)];
      const isHidden = isHiddenAt("New");
      const mine = [been("New", 300, [visit(8)])];
      expect(scores({ averages: low, isHidden, eating: ["ana"], places: mine })).toEqual([
        ["New", 8, 1],
      ]);
      const ramen = ["A", "B"].map((name) => replacing(name, 9000, `${name} old`, "ramen"));
      const liked = {
        rows: [...ramen, row("Noodle Yard", 100, "ramen")],
        averages: [gave("ana", "A old", 9), gave("ana", "B old", 9)],
        eating: ["ana"],
      };
      expect(ideas(liked)).toHaveLength(1);
      expect(ideas({ ...liked, isHidden: isHiddenAt("B") })).toEqual([]);
    });
  });

  it("gives its food to a place saved under the old ID, and is counted once", () => {
    const greek = [replacing("New", 300, "Old", "greek"), row("Plain", 400, "pizza")];
    const places = [been("Old", 300, [visit(8)])];
    expect(ideas({ rows: greek, places, fancy: { food: "greek" } })).toMatchObject([
      { savedId: "my-Old", fancy: { food: "greek" } },
    ]);
    // One of each, in the order of the files. Counted twice, greek would come first.
    const around = { here, metres: 3000, wants: [], shared: [], rows: [...greek].reverse() };
    const foods = fanciesHere({ ...around, places }).flatMap((one) =>
      "food" in one ? one.food : [],
    );
    expect(foods).toEqual(["pizza", "greek"]);
  });

  it("changes nothing with short rows, or with nonsense at the end", () => {
    const short = row("New", 300).slice(0, 7) as unknown as PlaceRow;
    for (const end of [undefined, null, "Old", 7, {}, [], ["uk-Old"], [[7]], [null]]) {
      const odd = [...short, null, null, null, end] as unknown as PlaceRow;
      for (const one of [short, odd]) {
        expect(scores({ rows: [one], averages: [gave("ana", "New", 9)] })).toEqual([["New", 9, 1]]);
        expect(scores({ rows: [one], averages: [gave("ana", "Old", 9)] })).toEqual([]);
      }
    }
  });

  it("leaves an old ID that still has a row of its own as it is", () => {
    const both = [...rows, row("Old", 300)];
    expect(scores({ rows: both, averages: [gave("ana", "Old", 9)] })).toEqual([["Old", 9, 1]]);
    expect(replacementsIn(both, [])).toEqual(new Map());
    // And one that says it replaced itself.
    expect(replacementsIn([replacing("New", 300, "New")], [])).toEqual(new Map());
  });
});
