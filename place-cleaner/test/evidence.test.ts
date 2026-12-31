import assert from "node:assert/strict";
import { test } from "node:test";
import { chainsIn, evidenceFor, placesIn } from "../src/evidence.ts";
import { matcher, type Registered } from "../src/register.ts";
import type { Tidied } from "../src/types.ts";
import { tidied } from "./fixtures.ts";

let made = 0;

/** The register's entry for the café in the fixtures, unless something else is given. */
const registered = (changes: Partial<Registered> = {}): Registered => ({
  id: `made-up-${++made}`,
  council: "101",
  name: "Test Café",
  type: "Restaurant/Cafe/Canteen",
  street: "1 Example Street",
  postcode: "M1 1AA",
  position: { longitude: -2.2374, latitude: 53.4809 },
  isHome: false,
  ...changes,
});
const home = (name: string) =>
  registered({ name, street: "", postcode: "", position: undefined, isHome: true });

const joined = (changes: Partial<Tidied> = {}) => ({
  ...tidied(changes),
  replaces: [],
  isMaybeDouble: false,
});

type Known = Partial<Parameters<typeof evidenceFor>[1]>;
const gather = (place: Partial<Tidied>, known: Known = {}) =>
  evidenceFor(joined(place), { language: "en", chains: new Set(), places: () => false, ...known });

/** A register with these, in which council 102 is read too, and 103 failed if `failed` says so. */
const registerOf = (entries: Registered[], failed: string[] = []) => {
  const far = { longitude: -1.5, latitude: 53.8 };
  const other = registered({ council: "102", name: "Far Bar", postcode: "LS1 1AA", position: far });
  return matcher([...entries, other], "en", failed);
};
const neighbour = registered({ name: "Example Bar", street: "8 Example Street" });

test("finds a place in the register, with its council", () => {
  const known = gather({}, { register: registerOf([registered()]) });
  assert.equal(known.register, "public");
  assert.equal(known.council, "101");
  const atHome = gather(
    { name: "Cakes by Someone" },
    { register: registerOf([home("Cakes by Someone"), neighbour]) },
  );
  assert.equal(atHome.register, "home");
  assert.equal(atHome.council, "101");
});

test("says when a home in the register is called a restaurant or pub", () => {
  const known = (type: string) => {
    const entries = [{ ...home("Quuxo"), type }, neighbour];
    return gather({ name: "Quuxo" }, { register: registerOf(entries) }).isPremises;
  };
  assert.equal(known("Restaurant/Cafe/Canteen"), true);
  assert.equal(known("Pub/bar/nightclub"), true);
  assert.equal(known("Mobile caterer"), undefined);
  assert.equal(known("Other catering premises"), undefined);
});

test("a place that was never in the register isn't lost", () => {
  const register = registerOf([neighbour]);
  assert.equal(gather({}, { register }).register, "never");
  const before = { wasInRegister: false, missing: 0 };
  assert.equal(gather({}, { register, before }).register, "never");
});

test("only a place that was there is lost, and only if its own council was read", () => {
  const before = { wasInRegister: true, registerId: "gone", council: "101", missing: 0 };
  const lost = gather({}, { register: registerOf([neighbour]), before });
  assert.equal(lost.register, "lost");
  // To know which council to ask next month.
  assert.equal(lost.council, "101");
  const failed = registerOf([neighbour], ["103"]);
  assert.equal(gather({}, { register: failed, before }).register, "lost");
  // Its neighbours are another council's, on a border.
  const own = { ...before, council: "103" };
  assert.equal(gather({}, { register: failed, before: own }).register, "unread");
  // Its council was read, but it may be another's now.
  const elsewhere = registerOf([registered({ ...neighbour, postcode: "M1 9ZZ" })], ["103"]);
  assert.equal(gather({}, { register: elsewhere, before }).register, "unread");
  // A council that is gone from the list, or that we never knew.
  assert.equal(
    gather({}, { register: failed, before: { ...before, council: "999" } }).register,
    "unread",
  );
  assert.equal(
    gather({}, { register: failed, before: { ...before, council: undefined } }).register,
    "unread",
  );
});

test("a place isn't lost while the register still has the entry that it matched", () => {
  const entry = registered({ id: "still-there" });
  const first = gather({}, { register: registerOf([entry]) });
  assert.equal(first.registerId, "still-there");
  const before = { wasInRegister: true, registerId: "still-there", council: "101", missing: 0 };
  const now = (name: string, entries: Registered[], street = "1 Example Street") => {
    const known = gather({ name, street }, { register: registerOf(entries), before });
    return [known.register, known.lastRegister, known.registerId];
  };
  const stays = ["unread", "public", "still-there"];
  // Overture writes the address in another way, so its nearly equal name is no match any more.
  const misspelt = [{ ...entry, name: "Exampel's Pizza" }];
  assert.equal(now("Exampels", misspelt)[0], "public");
  assert.deepEqual(now("Exampels", misspelt, "Example House"), stays);
  // One more business gets the word that was rare until now.
  const house = { ...entry, name: "House Quuxo" };
  const others = (count: number) =>
    Array.from({ length: count }, (_, n) =>
      registered({ name: `Quuxo ${n}`, postcode: "LS1 1AA", position: undefined }),
    );
  assert.equal(now("Quuxo Grill Kitchen House", [house, ...others(49)])[0], "public");
  assert.deepEqual(now("Quuxo Grill Kitchen House", [house, ...others(50)]), stays);
  // Only when the entry itself is gone.
  assert.deepEqual(now("Exampels", [neighbour]), ["lost", undefined, "still-there"]);
  // From before we remembered which one it was.
  const unknown = { ...before, registerId: undefined };
  assert.equal(
    gather({}, { register: registerOf([neighbour]), before: unknown }).register,
    "unread",
  );
});

test("a place whose own entry is still there wasn't replaced at its door", () => {
  const next = registered({ name: "Example Noodles" });
  const own = registered({ id: "own", street: "Example House", name: "Exampel's Pizza" });
  const isReplaced = (registerId: string) =>
    gather(
      { name: "Exampels" },
      {
        register: registerOf([next, own]),
        places: () => true,
        before: { wasInRegister: true, registerId, council: "101", missing: 0 },
      },
    ).isReplacedAtDoor;
  assert.ok(!isReplaced("own"));
  assert.ok(isReplaced("gone"));
});

test("without the register, what it said last time still stands", () => {
  const failed = registerOf([registered({ name: "Example Bar", postcode: "M1 9ZZ" })], ["103"]);
  for (const register of [undefined, failed]) {
    for (const registerSaid of ["public", "lost", "never"] as const) {
      const before = { wasInRegister: true, registerSaid, wasReplaced: true as const, missing: 0 };
      const known = gather({}, { register, before });
      assert.deepEqual([known.register, known.lastRegister], ["unread", registerSaid]);
      assert.equal(known.isReplacedAtDoor, registerSaid !== "public");
    }
  }
});

test("an entry that the register gave to the next business isn't the old one's any more", () => {
  const before = { wasInRegister: true, registerId: "reused", council: "101", missing: 0 };
  const now = (name: string, entryName: string, isListed: boolean, street = "1 Example Street") => {
    const register = registerOf([registered({ id: "reused", name: entryName })]);
    const places = () => isListed;
    const known = gather({ name, street }, { register, before, places });
    return [known.register, known.lastRegister, known.isReplacedAtDoor];
  };
  assert.deepEqual(now("Quuxo Grill", "Corge Noodles", true), ["lost", undefined, true]);
  // Overture has no other place for it, so this may be its new name.
  assert.deepEqual(now("Quuxo Grill", "Corge Noodles", false), ["unread", "public", false]);
  // Its own name in another spelling, at an address that we can't compare, also when Overture has both.
  const own = ["unread", "public", false];
  assert.deepEqual(now("Exampels Grill", "Exampel Griller", true, "Example House"), own);
});

test("a council that is no longer listed keeps nothing in the register for good", () => {
  const known = (missing: number, council: string, failed: string[] = []) => {
    const before = { wasInRegister: true, registerId: "gone", registerSaid: "public" } as const;
    const register = registerOf([neighbour], failed);
    return gather({}, { register, before: { ...before, council, missing } }).lastRegister;
  };
  assert.equal(known(5, "999"), "public");
  assert.equal(known(6, "999"), undefined);
  // This one only failed.
  assert.equal(known(6, "103", ["103"]), "public");
});

test("an entry that lost its address is a home from then on", () => {
  const before = { wasInRegister: true, registerId: "own", council: "101", missing: 0 };
  // Its name alone wouldn't say so, because there are two.
  const entries = [{ ...home("Cakes by Someone"), id: "own" }, home("Cakes by Someone"), neighbour];
  const known = gather({ name: "Cakes by Someone" }, { register: registerOf(entries), before });
  assert.deepEqual([known.register, known.registerId], ["home", undefined]);
});

test("never remembers which entry of the register is a home", () => {
  const before = { wasInRegister: true, registerId: "shop", council: "101", missing: 0 };
  const cakes = registerOf([home("Cakes by Someone"), neighbour]);
  const known = gather({ name: "Cakes by Someone" }, { register: cakes, before });
  assert.deepEqual([known.register, known.registerId], ["home", undefined]);
});

test("a home that is called a restaurant stays one while its match is hidden", () => {
  const before = { wasInRegister: true, wasHome: true, council: "101", missing: 0 };
  const failed = registerOf([{ ...home("Quuxo") }, neighbour], ["103"]);
  const known = (wasPremises?: true) =>
    gather({ name: "Quuxo" }, { register: failed, before: { ...before, wasPremises } });
  assert.deepEqual([known(true).register, known(true).isPremises], ["home", true]);
  assert.equal(known().isPremises, undefined);
});

test("says unread without a register, or where a council may have failed", () => {
  const before = { wasInRegister: true, council: "101", missing: 0 };
  assert.equal(gather({}).register, "unread");
  assert.equal(gather({}, { before }).register, "unread");
  const failed = registerOf([registered({ name: "Example Bar", postcode: "M1 9ZZ" })], ["103"]);
  assert.equal(gather({}, { register: failed }).register, "unread");
});

test("a home stays a home until it has a public address", () => {
  const before = { wasInRegister: true, wasHome: true, council: "101", missing: 0 };
  const cakes = { name: "Cakes by Someone" };
  // A second one with the name, so neither is a match any more.
  const two = registerOf([home("Cakes by Someone"), home("Cakes by Someone"), neighbour]);
  assert.equal(gather(cakes, { register: two }).register, "never");
  assert.equal(gather(cakes, { register: two, before }).register, "home");
  assert.equal(gather(cakes, { register: registerOf([neighbour]), before }).register, "home");
  assert.equal(gather(cakes, { before }).register, "home");
  const shop = registerOf([registered({ name: "Cakes by Someone" })]);
  assert.equal(gather(cakes, { register: shop, before }).register, "public");
});

test("is replaced only by another business at its door that Overture has too", () => {
  const next = registered({ name: "Example Noodles" });
  const isReplaced = (
    entries: Registered[],
    places: Partial<Tidied>[],
    old: Partial<Tidied> = {},
  ) => {
    const register = registerOf(entries);
    const all = [joined(old), ...places.map((place) => joined(place))];
    return gather(old, { register, places: placesIn(all, register) }).isReplacedAtDoor;
  };
  const noodles = { name: "Example Noodles" };
  assert.ok(isReplaced([next], [noodles]));
  // Overture doesn't have it, or says that it has closed.
  assert.ok(!isReplaced([next], []));
  assert.ok(!isReplaced([next], [{ ...noodles, status: "permanently_closed" }]));
  // Closed for a while, it still has the door.
  assert.ok(isReplaced([next], [{ ...noodles, status: "temporarily_closed" }]));
  // The old one is there too, under its own name or a longer one.
  assert.ok(!isReplaced([next, registered()], [noodles]));
  assert.ok(!isReplaced([registered({ name: "Test Café Bar" })], [{ name: "Test Café Bar" }]));
  // Several names in one, as shared kitchens have.
  const shared = { name: "Example Noodles / Test Café / Example Tacos" };
  assert.ok(!isReplaced([registered(shared)], [shared]));
  // One place under two names starts with the same word, if that isn't about food.
  const renamed = { name: "Quuxo Pizzeria" };
  assert.ok(!isReplaced([registered(renamed)], [renamed], { name: "Quuxo London" }));
  const other = { name: "Example Café House" };
  assert.ok(isReplaced([registered(other)], [other], { name: "Quuxo Café House" }));
  const pizza = { name: "Pizza Example" };
  assert.ok(isReplaced([registered(pizza)], [pizza], { name: "Pizza Quuxo" }));
  // Next door, or in another unit.
  assert.ok(!isReplaced([registered({ ...next, street: "3 Example Street" })], [noodles]));
  assert.ok(!isReplaced([registered({ ...next, street: "Unit 2, 1 Example Street" })], [noodles]));
  // With several at one door it is a shared building, which says little.
  assert.ok(!isReplaced([next, registered({ name: "Example Tacos" })], [noodles]));
  // Nor when the other is in a unit, or only makes food.
  const upstairs = registered({ name: "Example Tacos", street: "Unit 2, 1 Example Street" });
  assert.ok(!isReplaced([next, upstairs], [noodles]));
  const maker = registered({ name: "Example Sauces", type: "Manufacturers/packers" });
  assert.ok(!isReplaced([next, maker], [noodles]));
  // A hotel can have the old one inside.
  assert.ok(!isReplaced([registered({ ...next, type: "Hotel/bed & breakfast" })], [noodles]));
  const hotel = { name: "Example Hotel" };
  assert.ok(!isReplaced([registered(hotel)], [hotel]));
  // A name of only signs can't be compared.
  assert.ok(!isReplaced([next], [noodles], { name: "🍜" }));
});

test("a business that Overture left out twice doesn't count as one that it has", () => {
  const entry = registered();
  const register = registerOf([entry]);
  const has = (missing: number) => placesIn([joined()], register, () => missing)(entry);
  assert.deepEqual([0, 1, 2, 8].map(has), [true, true, false, false]);
});

test("knows what the last look at its website found", () => {
  const look = (website: string | undefined, known: Known = {}) =>
    gather({ website }, known).website;
  const websites = {
    "https://works.example/": { menu: "https://works.example/menu" },
    "https://dead.example/": {
      isDead: true,
      failed: "2026-12-01",
      menu: "https://dead.example/menu",
    },
    "https://failed.example/": { failed: "2026-12-01" },
  } as const;
  assert.equal(look("https://works.example/", { websites }), "works");
  assert.equal(look("https://dead.example/", { websites }), "dead");
  assert.equal(look("https://failed.example/", { websites }), "unknown");
  assert.equal(look("https://new.example/", { websites }), "unknown");
  assert.equal(look("https://works.example/"), "unknown");
  assert.equal(look(undefined, { websites }), "none");
  // The keys are strangers' text, and so is this.
  assert.equal(look("constructor", { websites }), "unknown");
  assert.equal(look("__proto__", { websites }), "unknown");

  assert.equal(
    gather({ website: "https://works.example/" }, { websites }).menu,
    "https://works.example/menu",
  );
  assert.equal(gather({ website: "https://dead.example/" }, { websites }).menu, undefined);
});

test("knows what its website says", () => {
  const website = "https://cafe.example/";
  const about = (isAbout: string[], place: Partial<Tidied> = {}) =>
    gather({ website, ...place }, { websites: { [website]: { isAbout } } }).isAboutPlace;
  assert.ok(about(["THE TEST CAFE"]));
  assert.ok(about(["Example Bar", "m11aa"]));
  assert.ok(about(["one"], { id: "one" }));
  assert.ok(!about(["Example Bar", "M1 1AB"]));
  assert.ok(!about([]));
  // Nothing isn't a name or a postcode.
  assert.ok(!about(["", "!"], { name: "🍜", postcode: "" }));

  const plain = gather({ website }, { websites: { [website]: {} } });
  assert.deepEqual([plain.isAboutPlace, plain.saysClosed, plain.saysShop], [false, false, false]);
  const websites = { [website]: { saysClosed: true, saysShop: true } } as const;
  const said = gather({ website }, { websites });
  assert.deepEqual([said.saysClosed, said.saysShop], [true, true]);
});

test("takes how long Overture has left it out from the memory", () => {
  assert.equal(gather({}).missing, 0);
  assert.equal(gather({}, { before: { wasInRegister: false, missing: 3 } }).missing, 3);
});

/** A place with each of these websites, all with one name and each 1 km from the next. */
const named = (name: string, websites: (string | undefined)[], metres = 1000) =>
  websites.map((website, at) => tidied({ name, website, latitude: 53 + (at * metres) / 111_195 }));
const none = undefined;
/** Whether a place with this name and website, or without one, is a branch when these places are there. */
const isChain = (websites: (string | undefined)[], metres?: number, website?: string) => {
  const chains = chainsIn(named("Example Cakes", websites, metres), "en");
  return gather({ name: "Example Cakes", website }, { chains }).isChain;
};

test("a chain is a name that at least five places have, some of them with one website", () => {
  const site = ["https://www.pies.example/leeds", "http://pies.example/", none, none, none];
  const names = [
    "Example Pies",
    "EXAMPLE PIES",
    "The Example Pies",
    "Example Pies Ltd",
    "Example Piés",
  ];
  const five = named("", site).map((place, at) => ({ ...place, name: names[at]! }));
  const chains = chainsIn([...five, ...named("🍜", site), tidied()], "en");
  assert.equal(chainsIn(five.slice(0, 4), "en").size, 0);
  assert.ok(!gather({ name: "🍜", website: site[0] }, { chains }).isChain);
  assert.ok(gather({ name: "Example Pies Limited" }, { chains }).isChain);
  assert.ok(!gather({}, { chains }).isChain);
});

test("five bakers called the same with no shared website are no chain", () => {
  assert.ok(!isChain([none, none, none, none, none]));
  assert.ok(!isChain(["https://one.example/", "https://two.example/", none, none, none]));
  // Sites that anybody can have a page on.
  const both = (site: string) =>
    isChain([`https://${site}/one`, `https://${site}/two`, none, none, none]);
  assert.ok(both("cakes.example"));
  assert.ok(!both("www.just-eat.co.uk"));
  assert.ok(!both("example.square.site"));
  assert.ok(!both("linktr.ee"));
  assert.ok(!both("example.top"));
  // Only the end of one of those names.
  assert.ok(both("notwix.com"));
});

test("one place that is listed twice makes no chain", () => {
  const twice = ["https://cakes.example/", "https://cakes.example/", none, none, none];
  assert.ok(!isChain(twice, 290));
  assert.ok(isChain(twice, 310));
});

test("a common name is a chain only for the places on the shared website", () => {
  const shared = ["https://cakes.example/a", "https://www.cakes.example/b"];
  const others = (count: number) => Array.from({ length: count }, () => none);
  assert.ok(isChain([...shared, ...others(4)]));
  // Two of seven are less than a third, also when no other has a website.
  const few = [...shared, ...others(5)];
  assert.ok(!isChain(few));
  assert.ok(!isChain(few, undefined, "https://baker.example/"));
  assert.ok(isChain(few, undefined, "https://cakes.example/c"));
  // One place listed twice still isn't a chain, nor are two on a site that anybody can use.
  assert.ok(!isChain(few, 290, "https://cakes.example/c"));
  const anybodys = ["https://linktr.ee/a", "https://linktr.ee/b", ...others(5)];
  assert.ok(!isChain(anybodys, undefined, "https://linktr.ee/c"));
});
