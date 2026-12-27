import { checkAnswer, neverOnMenu, whatIsSent, withoutDishes, withoutPlace } from "../src/order";
import { basisLine, leftOutLine, reasonFor, skipReason } from "../src/order-reasons";
import type { Place, Visit } from "../src/places";

/** The server's own code. Its types need the server's, which aren't here. */
const { orderFrom, readMenu } = jest.requireActual<{
  orderFrom: (body: unknown) => unknown;
  readMenu: (order: unknown) => { left: Map<number, number> };
}>("../../server/src/order-picks.ts");

const nothing = { loves: [], notKeen: [], neverEats: [] };
let made = 0;
const visit = (visitedOn: string, rated: Record<string, "loved" | "ok" | "not-again">): Visit => ({
  id: `v${++made}`,
  visitedOn,
  score: 8,
  dishes: Object.keys(rated),
  dishRatings: Object.entries(rated).map(([dish, rating]) => ({
    dish,
    rating,
  })),
  people: ["Secret Person"],
  note: "Secret note",
  noteShared: false,
  photos: ["secret-photo.jpg"],
  lists: [],
  pricePence: 1234,
});
const place = (name: string, ...visits: [Visit, ...Visit[]]): Place => ({
  id: name,
  name,
  kind: "Restaurant",
  address: "1 Secret Street",
  position: { longitude: -1.2345, latitude: 53.4321 },
  sharesName: false,
  score: 8,
  visits,
});
const here = place(
  "Corner Curry",
  visit("2026-10-12", { "Black daal": "loved", "Garlic naan": "not-again" }),
  visit("2026-09-01", { "Garlic naan": "not-again" }),
);
const diary = [
  here,
  place("Spice House", visit("2026-08-02", { "Lamb biryani": "loved", "Beef curry": "loved" })),
  place("Oak Grill", visit("2026-07-02", { "lamb biryani!": "loved", "Prawn curry": "loved" })),
];
const menu = [
  { name: "Small plates" },
  { name: "Onion bhaji", pence: 550 },
  { name: "Chilli paneer", pence: 850 },
  { name: "Pork samosa", pence: 600 },
  { name: "Mains" },
  { name: "Lamb biryani", pence: 1350 },
  { name: "Mushroom masala", pence: 1100 },
  { name: "Black daal", pence: 700 },
  { name: "Slow-cooked, with smoked ham" },
  { name: "Garlic naan", pence: 350 },
];
const taste = {
  loves: ["curry", "crispy things"],
  notKeen: ["mushrooms"],
  neverEats: ["pork"],
};
const prepare = (more: Partial<Parameters<typeof whatIsSent>[0]> = {}) =>
  whatIsSent({ menu, taste, fancies: [], places: diary, here, ...more });
const ask = (more: Partial<Parameters<typeof whatIsSent>[0]> = {}) => prepare(more).sent;

describe("what is sent", () => {
  it("is the menu and a short summary, and nothing else, whatever is in the diary", () => {
    const sent = ask({ fancies: ["comfort food"] });
    expect(sent).toEqual({
      menu,
      taste: {
        ...taste,
        dishes: [
          { name: "Black daal", rating: "loved" },
          { name: "Garlic naan", rating: "not-again" },
          { name: "Lamb biryani", rating: "loved" },
          { name: "Beef curry", rating: "loved" },
          { name: "Prawn curry", rating: "loved" },
        ],
        kinds: [{ name: "curry", rating: "loved" }],
        fancies: "comfort food",
      },
    });
    const whole = JSON.stringify(sent);
    for (const secret of [/secret/i, /Corner|Spice House|Oak/, /2026|October/, /53\.4|1\.23/]) {
      expect(whole).not.toMatch(secret);
    }
    // The server's own check, which turns down anything it doesn't know.
    expect(orderFrom(sent)).toEqual(sent);
  });

  it("leaves out the name of the place, which menus often start with", () => {
    expect(withoutPlace([{ name: "CORNER CURRY" }, ...menu], "Corner Curry")).toEqual(menu);
  });

  it("leaves out the names of places close by too, but no dish that shares one", () => {
    const near = ["Corner Curry", "Oak Grill", "Fried Chicken", "Pizza", "Mains"];
    const dishes = [
      { name: "Fried chicken" },
      { name: "Pizza" },
      { name: "Oak Grill", pence: 900 },
    ];
    const lines = [{ name: "Welcome to Corner Curry" }, { name: "OAK GRILL" }, ...dishes];
    expect(withoutPlace(lines, undefined, near)).toEqual(dishes);
    expect(withoutPlace(lines, "Corner Curry")).toEqual(lines.slice(1));
    expect(withoutPlace(lines, undefined)).toEqual(lines);
  });

  it("is cut to what the server takes", () => {
    const long = "x".repeat(300);
    const many = (count: number, name = long) =>
      Array.from({ length: count }, (_, index) => `${index} ${name}`);
    const rated = Object.fromEntries(
      [...many(80, "dish"), long].map((name) => [name, "loved" as const]),
    );
    const sent = ask({
      menu: many(400).map((name) => ({ name, pence: 999_999 })),
      taste: { loves: many(30), notKeen: many(30), neverEats: many(30) },
      fancies: many(3),
      places: [place("Big Diary", visit("2026-01-01", rated))],
    });
    expect(orderFrom(sent)).toEqual(sent);
    expect(sent.menu).toHaveLength(120);
    expect(sent.menu[0]).not.toHaveProperty("pence");
    expect(sent.taste.dishes).toHaveLength(60);
    expect(orderFrom(ask({ menu: [{ name: " " }, ...menu] }))).toBeDefined();
  });

  it("says how a dish was here before how it was elsewhere, and otherwise the latest", () => {
    const naan = (rating: "loved" | "not-again", day: string) => visit(day, { Naan: rating });
    const ratingOf = (...places: [Place, ...Place[]]) =>
      ask({ places, here: places[0] }).taste.dishes.find(({ name }) => name === "Naan")?.rating;
    const bad = place("B", naan("not-again", "2026-06-01"));
    const good = place("C", naan("loved", "2026-07-01"));
    expect(ratingOf(place("A", naan("loved", "2026-01-01")), bad)).toBe("loved");
    expect(ratingOf(place("Empty", visit("2026-01-01", {})), bad, good)).toBe("loved");
  });

  it("counts Not again only at the place it was said of", () => {
    const no = visit("2026-08-01", {
      "Beef curry": "not-again",
      "Fish curry": "not-again",
      Naan: "not-again",
    });
    const oak = place("Oak", no, visit("2026-02-01", { Chips: "loved" }));
    const bay = place("Bay", visit("2026-01-01", { Naan: "loved" }));
    const dishes = (at?: Place) => ask({ places: [oak, bay], here: at }).taste;
    expect(dishes(oak).kinds).toEqual([{ name: "curry", rating: "not-again" }]);
    expect(dishes(oak).dishes).toContainEqual({ name: "Naan", rating: "not-again" });
    // At another place, a new one and one we don't know. Loved counts from everywhere.
    const loved = [
      { name: "Chips", rating: "loved" },
      { name: "Naan", rating: "loved" },
    ];
    for (const at of [bay, undefined]) {
      expect(dishes(at).kinds).toEqual([]);
      expect(dishes(at).dishes).toHaveLength(2);
      expect(dishes(at).dishes).toEqual(expect.arrayContaining(loved));
      expect(prepare({ places: [oak, bay], here: at }).visits).toBe(2);
    }
    // They changed their mind about it there.
    const mixed = place("Oak", no, visit("2026-02-01", { Naan: "loved" }));
    expect(ask({ places: [mixed], here: undefined }).taste.dishes).toEqual([]);
  });

  it("counts only visits whose ratings were sent", () => {
    const unrated = place("Quiet Cafe", visit("2026-01-01", {}));
    expect(prepare({ places: [...diary, unrated] }).visits).toBe(4);
    expect(prepare({ places: [unrated], taste: nothing }).visits).toBe(0);
  });
});

describe("the answer", () => {
  const because = (from: string, item: number, name: string) => ({
    from,
    item,
    name,
  });
  const daal = {
    dish: 7,
    name: "Black daal",
    why: [because("dishes", 0, "Black daal")],
  };
  const bhaji = {
    dish: 1,
    name: "Onion bhaji",
    why: [because("loves", 1, "crispy things")],
  };
  const check = (answer: object, sent = ask({ taste: { ...taste, neverEats: [] } })) =>
    checkAnswer({ picks: [], skip: [], leftOut: [], ...answer }, sent);

  it("keeps a dish that is on the menu with a reason that was sent", () => {
    const naan = {
      dish: 9,
      name: "Garlic naan",
      why: [because("dishes", 1, "Garlic naan")],
    };
    expect(check({ picks: [daal, bhaji], skip: [naan] })).toEqual({
      picks: [daal, bhaji],
      skip: [naan],
      leftOut: [],
    });
  });

  it.each([
    ["isn't on the menu", { ...bhaji, dish: 99 }],
    ["has another name there", { ...bhaji, name: "Onion rings" }],
    ["has no reason", { ...bhaji, why: [] }],
    ["has a reason that wasn't sent", { ...bhaji, why: [because("loves", 5, "ramen")] }],
    ["has a reason with other words", { ...bhaji, why: [because("loves", 1, "gold")] }],
    ["has a reason against it", { ...bhaji, why: [because("notKeen", 0, "mushrooms")] }],
    ["points at a dish they didn't love", { ...bhaji, why: [because("dishes", 1, "Garlic naan")] }],
    [
      "they said Not again to",
      { dish: 9, name: "Garlic naan", why: [because("loves", 0, "curry")] },
    ],
  ])("drops one that %s", (_, wrong) => {
    expect(check({ picks: [wrong, daal] })?.picks).toEqual([daal]);
  });

  it("suggests what they said Not again to somewhere else", () => {
    const naan = { dish: 9, name: "Garlic naan", why: [because("loves", 0, "curry")] };
    const elsewhere = ask({ taste: { ...taste, neverEats: [] }, here: undefined });
    expect(check({ picks: [naan] }, elsewhere)?.picks).toEqual([naan]);
  });

  it("drops only the reason that is wrong, and a dish that comes twice", () => {
    const both = {
      ...bhaji,
      why: [because("loves", 9, "ramen"), ...bhaji.why],
    };
    expect(check({ picks: [both, bhaji] })?.picks).toEqual([bhaji]);
  });

  it("drops what holds something they never eat, also when only the line below says so", () => {
    const samosa = {
      dish: 3,
      name: "Pork samosa",
      why: [because("loves", 1, "crispy things")],
    };
    expect(check({ picks: [samosa, daal, bhaji] }, ask())).toEqual({
      picks: [bhaji],
      skip: [],
      leftOut: [
        {
          dish: 3,
          name: "Pork samosa",
          why: [because("neverEats", 0, "pork")],
        },
        { dish: 7, name: "Black daal", why: [because("neverEats", 0, "pork")] },
      ],
    });
  });

  it("isn't used at all in another shape", () => {
    for (const answer of [undefined, {}, { picks: [1] }, { picks: "x", skip: [], leftOut: [] }]) {
      expect(checkAnswer(answer, ask())).toBeUndefined();
    }
  });

  it("finds what is never eaten under a heading too", () => {
    const lines = [{ name: "Pork" }, { name: "Belly", pence: 900 }, { name: "Greens", pence: 400 }];
    expect(neverOnMenu(lines, ["pork"])).toEqual([0, 0, 0]);
    const more = [...lines, { name: "Desserts" }, { name: "Ices", pence: 400 }];
    expect(neverOnMenu(more, ["pork"])).toEqual([0, 0, 0, undefined, undefined]);
  });

  it("finds the same as the server", () => {
    const nevers = ["dairy", "pork", "mushrooms"];
    const { left } = readMenu(ask({ taste: { ...taste, neverEats: nevers } }));
    expect(neverOnMenu(menu, nevers)).toEqual(menu.map((_, at) => left.get(at)));
  });

  it("takes dishes that were shown off the menu, with the words below them", () => {
    expect(withoutDishes(menu, ["Black daal", "lamb biryani"]).map(({ name }) => name)).toEqual([
      "Small plates",
      "Onion bhaji",
      "Chilli paneer",
      "Pork samosa",
      "Mains",
      "Mushroom masala",
      "Garlic naan",
    ]);
  });
});

describe("the reasons", () => {
  type Because = [from: "loves" | "fancies" | "dishes" | "kinds" | "notKeen", name: string];
  const choice = (name: string, why: Because[]) => ({
    dish: 0,
    name,
    why: why.map(([from, words]) => ({ from, item: 0, name: words })),
  });
  const facts = {
    places: diary,
    here,
    fancies: ["comfort food", "something new"],
  };
  const why = (name: string, ...reasons: Because[]) => reasonFor(choice(name, reasons), facts);

  it("starts with this place, and says loved only when the names match", () => {
    expect(why("Black daal", ["dishes", "Black daal"])).toEqual({
      isLoved: true,
      text: "You loved it here in October.",
    });
    expect(why("Lamb biryani", ["dishes", "Lamb biryani"]).text).toBe(
      "You loved it at Spice House and Oak Grill.",
    );
    expect(why("Tarka daal", ["dishes", "Black daal"])).toEqual({
      isLoved: false,
      text: "New for you. You loved Black daal before.",
    });
  });

  it("uses what they told us", () => {
    expect(why("Onion bhaji", ["loves", "crispy things"]).text).toBe(
      "New for you. You love crispy things.",
    );
    expect(why("Dosa", ["kinds", "curry"]).text).toBe("New for you. You’ve loved curry before.");
    const empty = { places: [], here, fancies: ["comfort food"] };
    const both = choice("Lamb biryani", [
      ["loves", "curry"],
      ["fancies", "comfort food"],
    ]);
    expect(reasonFor(both, empty).text).toBe("You love curry, and fancy comfort food.");
  });

  it("never calls a dish they had something new", () => {
    const isNew: Because[] = [["fancies", "something new"]];
    const only = { ...facts, fancies: ["something new"] };
    expect(reasonFor(choice("Garlic naan", isNew), only).text).toBe("");
    expect(reasonFor(choice("Dosa", isNew), only).text).toBe(
      "New for you. You fancy something new.",
    );
  });

  it("says why to skip one", () => {
    const skip = (name: string, ...one: Because) => skipReason(choice(name, [one]), here);
    expect(skip("Garlic naan", "dishes", "Garlic naan")).toBe("You said “Not again” twice here.");
    expect(skip("Plain naan", "dishes", "Garlic naan")).toBe(
      "You said “Not again” to Garlic naan here.",
    );
    const once = place("Oak Grill", visit("2026-07-02", { Chips: "not-again" }));
    expect(skipReason(choice("Chips", [["dishes", "Chips"]]), once)).toBe(
      "You said “Not again” here.",
    );
    expect(skip("Mushroom masala", "notKeen", "mushrooms")).toBe("You’re not keen on mushrooms.");
  });

  it("never sounds as if a dish were halal or kosher", () => {
    for (const food of ["halal food", "Kosher food"]) {
      expect(why("Dosa", ["loves", food]).text).toBe("");
      expect(why("Dosa", ["loves", food], ["loves", "rice"]).text).toBe(
        "New for you. You love rice.",
      );
      expect(skipReason(choice("Dosa", [["notKeen", `non-${food}`]]), here)).toBe("");
    }
  });

  it("says what it rests on", () => {
    expect(basisLine("Corner Curry", 24)).toBe("Corner Curry, based on 24 visits");
    expect(basisLine("Corner Curry", 1)).toBe(
      "Corner Curry, based on 1 visit. We’re still learning your taste.",
    );
    expect(basisLine("Corner Curry", 4)).toMatch(/still learning/);
    expect(basisLine("Corner Curry", 5)).not.toMatch(/still learning/);
    expect(basisLine("Corner Curry", 0)).toBe("Corner Curry, based on what you told us");
    expect(basisLine(undefined, 12)).toBe("Based on 12 visits");
    expect(basisLine(undefined, 1)).toBe("Based on 1 visit. We’re still learning your taste.");
    expect(basisLine(undefined, 0)).toBe("Based on what you told us");
  });

  it("says that a dish may have a food, and never that it does", () => {
    expect(leftOutLine(["pork"])).toMatch(
      /^Left out: 1 dish that may have pork\. Menus don’t always/,
    );
    expect(leftOutLine(["pork", "dairy", "pork"])).toMatch(
      /^Left out: 2 dishes that may have pork and 1 that may have dairy\./,
    );
    // It must not sound as if the rest were halal.
    for (const word of ["halal", "Kosher", "vegan food"]) {
      expect(leftOutLine([word])).toMatch(
        /^Left out: 1 dish that may have something you never eat\./,
      );
    }
    expect(leftOutLine([])).toBeUndefined();
  });
});
