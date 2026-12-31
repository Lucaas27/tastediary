import assert from "node:assert/strict";
import { test } from "node:test";
import { decide, isLetIn } from "../src/decide.ts";
import type { Evidence } from "../src/types.ts";
import { evidence, tidied } from "./fixtures.ts";

type Changes = Parameters<typeof tidied>[0] & { isMaybeDouble?: boolean };

/** Nothing speaks for or against it. */
const nothing: Partial<Evidence> = { register: "never", website: "unknown", isAboutPlace: false };

/** The answer and reason, like "shown fine", for a café that we know nothing about but what is given. */
function said(place: Changes, known: Partial<Evidence> = {}, language = "en") {
  const { isMaybeDouble = false, ...changes } = place;
  const joined = { ...tidied({ confidence: 0.8, ...changes }), replaces: [], isMaybeDouble };
  const { answer, reason } = decide(joined, evidence({ ...nothing, ...known }), language);
  return `${answer} ${reason}`;
}

const sure = (confidence: number, known: Partial<Evidence> = {}, changes: Changes = {}) =>
  decide(
    { ...tidied({ confidence, ...changes }), replaces: [], isMaybeDouble: false },
    evidence({ ...nothing, ...known }),
    "en",
  ).sure;

const wide = ["food_and_drink", "restaurant"];
const bakery = ["food_and_drink", "casual_eatery", "bakery"];
const baker: Changes = { name: "Test Loaves", kind: "Bakery", categories: bakery };
const delivery = ["lifestyle_services", "food_service", "food_delivery_service"];
const pizza = [...delivery, "pizza_delivery_service"];
const cakes = ["shopping", "food_and_beverage_store", "patisserie_cake_shop"];

test("removes what Overture or its own website calls closed for good", () => {
  assert.equal(said({ status: "permanently_closed" }), "removed overture-closed");
  // Whatever else speaks for it.
  assert.equal(said({ status: "permanently_closed" }, evidence()), "removed overture-closed");
  assert.equal(said({}, { ...evidence(), saysClosed: true }), "removed website-closed");
});

test("removes what left the register, unless its website may still work", () => {
  assert.equal(said({}, { register: "lost", website: "dead" }), "removed left-register");
  assert.equal(said({}, { register: "lost", website: "none" }), "removed left-register");
  assert.equal(said({}, { register: "lost", website: "works" }), "search maybe-closed");
  // Nobody looked at it, or it turned us down: that proves nothing.
  assert.equal(said({}, { register: "lost", website: "unknown" }), "shown fine");
  assert.equal(said({}, { register: "lost", website: "refused" }), "shown fine");
});

test("another business at its door takes a place off the map, and never removes it", () => {
  const isReplacedAtDoor = true;
  const old = { confidence: 0.79 };
  assert.equal(said(old, { isReplacedAtDoor, website: "dead" }), "search replaced-at-door");
  // Two can share a door, so even with a dead website it is no proof.
  assert.equal(said(old, { isReplacedAtDoor, website: "none" }), "search maybe-closed");
  assert.equal(said({}, { isReplacedAtDoor, website: "dead" }), "search maybe-closed");
});

test("only a website of its own keeps a replaced place on the map", () => {
  const replaced = { isReplacedAtDoor: true, website: "works" } as const;
  const own = { name: "The Quuxo Grill", website: "https://www.quuxo-london.example/" };
  assert.equal(said({ website: "https://pubs.example/quuxo" }, replaced), "search maybe-closed");
  assert.equal(said({}, { ...replaced, isAboutPlace: true }), "shown good-evidence");
  assert.equal(said(own, replaced), "shown fine");
  // It failed once, which isn't enough.
  assert.equal(said(own, { ...replaced, website: "unknown" }), "shown fine");
  assert.equal(said(own, { ...replaced, website: "dead" }), "search maybe-closed");
  // Any grill can have that word.
  const grills = { ...own, website: "https://grill.example/" };
  assert.equal(said(grills, replaced), "search maybe-closed");
});

test("looks at how long Overture has left it out", () => {
  assert.equal(said({}, { missing: 1 }), "shown fine");
  assert.equal(said({}, { missing: 2 }), "search gone-from-overture");
  assert.equal(said({}, { missing: 5 }), "search gone-from-overture");
  assert.equal(said({}, { missing: 6 }), "removed gone-from-overture");
  // Something still speaks for it, but it doesn't come back on the map.
  assert.equal(said({}, { missing: 6, website: "works" }), "search gone-from-overture");
  assert.equal(said({}, { missing: 9, register: "public" }), "search gone-from-overture");
});

test("removes a home in the register", () => {
  assert.equal(said({}, { register: "home" }), "removed maybe-home");
  assert.equal(said({}, { register: "home", website: "works" }), "removed maybe-home");
});

test("a restaurant or pub that only shares its name with a home is in the search", () => {
  const home = { register: "home", isPremises: true } as const;
  assert.equal(said({}, home), "search maybe-home");
  assert.equal(said({}, { register: "home" }), "removed maybe-home");
  assert.equal(said({ confidence: 0.79 }, home), "removed maybe-home");
  assert.equal(said({ street: "Example Street" }, home), "removed maybe-home");
  assert.equal(said(baker, home), "removed maybe-home");
  assert.equal(said({ categories: ["food_truck_stand"] }, home), "removed maybe-home");
});

test("removes what may be someone cooking at home", () => {
  const custom = { categories: [...cakes, "custom_cakes_shop"] };
  const named = { name: "Test Home Bakers" };
  for (const place of [custom, named]) {
    assert.equal(said(place), "removed maybe-home");
    assert.equal(said(place, { register: "unread", website: "works" }), "removed maybe-home");
    assert.equal(said(place, { saysShop: true }), "shown fine");
    assert.equal(said(place, { register: "public" }), "shown good-evidence");
    assert.equal(said(place, { isChain: true }), "shown fine");
  }
});

test("keeps a bakery without a register entry or a website in the search", () => {
  assert.equal(said(baker, { website: "none" }), "search maybe-home");
  assert.equal(said(baker, { website: "dead" }), "search maybe-home");
  assert.equal(said(baker, { website: "unknown" }), "shown fine");
  assert.equal(said(baker, { website: "works" }), "shown fine");
  assert.equal(said({}, { website: "none" }), "shown fine");
  // With a real sign of a home it goes.
  assert.equal(said(baker, { register: "home", website: "none" }), "removed maybe-home");
  const named = { ...baker, name: "Test Home Bakers" };
  assert.equal(said(named, { website: "none" }), "removed maybe-home");
});

test("a register that couldn't be read is not the same as never", () => {
  assert.equal(said(baker, { register: "unread", website: "none" }), "shown fine");
});

test("a register that couldn't be read says what it said last time", () => {
  const last = (lastRegister: Evidence["lastRegister"], known: Partial<Evidence> = {}) =>
    ({ register: "unread", lastRegister, ...known }) as const;
  const was = last("public");
  const low = { confidence: 0.4 };
  // Each of these would go without it.
  assert.equal(said({}, last("public", { missing: 6 })), "search gone-from-overture");
  assert.equal(said({ categories: ["shopping", "custom_cakes_shop"] }, was), "shown fine");
  assert.equal(said({ categories: cakes }, was), "shown fine");
  assert.equal(said({ categories: delivery }, was), "shown fine");
  assert.equal(said(low, was), "shown fine");
  assert.equal(said(low, last("public", { website: "dead" })), "shown fine");
  // It is only good evidence if it was so already.
  assert.equal(said({}, last("public", { wasGood: true })), "shown good-evidence");
  assert.equal(said({}, last("never", { wasGood: true })), "shown fine");
  // What was off the map doesn't come back on it.
  assert.equal(said({}, last("lost", { website: "dead" })), "removed left-register");
  assert.equal(said(baker, last("never", { website: "none" })), "search maybe-home");
});

test("a branch of a chain is never a home", () => {
  assert.equal(said({}, { register: "home", isChain: true }), "shown fine");
  assert.equal(said(baker, { website: "none", isChain: true }), "shown fine");
});

test("removes what its name calls something else, if nothing speaks for food", () => {
  const washing = { name: "Test Car Wash", categories: wide };
  assert.equal(said(washing), "removed not-food");
  assert.equal(said({ ...washing, categories: [] }), "removed not-food");
  assert.equal(said(washing, { register: "public" }), "shown good-evidence");
  assert.equal(said(washing, { menu: "https://cafe.example/menu" }), "shown fine");
  // A word for food speaks against a removal, but doesn't put it on the map.
  assert.equal(said({ ...washing, name: "Car Wash Café" }), "search maybe-not-food");
});

test("knows shops and shows by their name, but only without a narrow category", () => {
  for (const name of [
    "Example News Newsagents",
    "Test Mini Market",
    "Iceland - Testtown",
    "The Test Podcast",
  ]) {
    assert.equal(said({ name, categories: wide }), "removed not-food");
    assert.equal(said({ name, categories: bakery }), "shown fine");
  }
  assert.equal(said({ name: "Taste of Iceland", categories: wide }), "shown fine");
  assert.equal(said({ name: "Iceland Café", categories: wide }), "search maybe-not-food");
});

test("'The Old Post Office' is a pub", () => {
  const pub = { kind: "Pub or bar", categories: ["food_and_drink", "bar", "pub"] };
  assert.equal(said({ ...pub, name: "The Old Post Office" }), "shown fine");
  assert.equal(said({ ...pub, name: "The Post Office" }), "shown fine");
});

test("keeps a company off the map if nothing speaks for food", () => {
  const company = { name: "Example Holdings Ltd", categories: wide };
  assert.equal(said(company), "search maybe-not-food");
  assert.equal(said(company, { menu: "https://cafe.example/menu" }), "shown fine");
  assert.equal(said(company, { register: "public" }), "shown good-evidence");
  // Overture guesses a narrow one for a company too. A word for food speaks against that.
  assert.equal(said({ ...company, categories: bakery }), "search maybe-not-food");
  const loaves = { name: "Example Bakery Ltd", categories: bakery };
  assert.equal(said(loaves), "shown fine");
  assert.equal(said({ ...company, name: "Example Place" }), "shown fine");
});

test("keeps who sells to shops, or owns them, in the search", () => {
  for (const name of ["Quuxo Bakery Wholesale", "Quuxo Taverns Group", "Quuxo Wine Merchants"]) {
    assert.equal(said({ name, categories: bakery }), "search maybe-not-food");
    assert.equal(said({ name, categories: bakery }, { register: "public" }), "shown good-evidence");
  }
});

test("without words for a language, a name takes nothing away", () => {
  const known = {};
  assert.equal(said({ name: "Test Car Wash", categories: wide }, known, "xx"), "shown fine");
  assert.equal(said({ name: "Test Parcels", categories: delivery }, known, "xx"), "shown fine");
});

test("keeps what is closed for a while in the search", () => {
  assert.equal(said({ status: "temporarily_closed" }, evidence()), "search closed-for-now");
});

test("a dead website counts only with a low score and without the register", () => {
  assert.equal(said({ confidence: 0.59 }, { website: "dead" }), "search maybe-closed");
  assert.equal(said({ confidence: 0.6 }, { website: "dead" }), "shown fine");
  assert.equal(
    said({ confidence: 0.59 }, { website: "dead", register: "public" }),
    "shown good-evidence",
  );
});

test("a dead website alone never takes a place off the map", () => {
  const known = { website: "dead", register: "unread" } as const;
  assert.equal(said({ confidence: 0.8, sources: 1 }, known), "shown fine");
});

test("never having been in the register takes nothing away", () => {
  assert.equal(said({ confidence: 0.8 }, { register: "never" }), "shown fine");
});

test("keeps one weak source with nothing else in the search", () => {
  const weak = { confidence: 0.55, sources: 1, website: undefined };
  const website = "none";
  assert.equal(said(weak, { website }), "search one-weak-source");
  assert.equal(said({ ...weak, sources: 2 }, { website }), "shown fine");
  assert.equal(said({ ...weak, confidence: 0.6 }, { website }), "shown fine");
  assert.equal(said({ ...weak, hasSocial: true }, { website }), "shown fine");
  assert.equal(said(weak, { website: "unknown" }), "shown fine");
  assert.equal(said(weak, { website, register: "public" }), "shown good-evidence");
});

// The fixture has a number and a street, "1 Example Street".
const noDoor = { street: "Example Street" };

test("a dead website counts below a high score if the register should have the place", () => {
  const known = { website: "dead" } as const;
  const old = { sources: 1, confidence: 0.79 };
  assert.equal(said(old, known), "search maybe-closed");
  assert.equal(said({ ...old, hasSocial: true }, known), "search maybe-closed");
  assert.equal(said({ ...old, confidence: 0.8 }, known), "shown fine");
  assert.equal(said({ ...old, sources: 2 }, known), "shown fine");
  assert.equal(said({ ...old, ...noDoor }, known), "shown fine");
  assert.equal(said(old, { ...known, register: "unread" }), "shown fine");
  assert.equal(said(old, { ...known, register: "public" }), "shown good-evidence");
});

test("the score that everything of one source gets is as good as none", () => {
  const website = "none";
  // The fixture has a phone number too.
  const same = { confidence: 0.77, sources: 1, website: undefined };
  assert.equal(said(same, { website }), "search one-weak-source");
  assert.equal(said({ ...same, hasSocial: true }, { website }), "search one-weak-source");
  // Some come with a rounding error.
  const nearly = { ...same, confidence: 0.7699999809265137 };
  assert.equal(said(nearly, { website }), "search one-weak-source");
  assert.equal(said({ ...same, confidence: 0.78 }, { website }), "shown fine");
  assert.equal(said({ ...same, confidence: 0.76 }, { website }), "shown fine");
  assert.equal(said({ ...same, sources: 2 }, { website }), "shown fine");
  // Somebody who was there added it.
  assert.equal(said({ ...same, phone: undefined }, { website }), "shown fine");
  // Without a number, or without the register, not being found there says nothing.
  assert.equal(said({ ...same, ...noDoor }, { website }), "shown fine");
  assert.equal(said(same, { website, register: "unread" }), "shown fine");
  assert.equal(said(same, { website, register: "public" }), "shown good-evidence");
  // A website of its own speaks for it, and any other doesn't.
  const site = { ...same, name: "Quuxo", website: "https://quuxo.example/" };
  assert.equal(said(site, { website: "works" }), "shown fine");
  assert.equal(said({ ...site, name: "Corge" }, { website: "works" }), "search one-weak-source");
});

test("keeps a low score in the search, unless something speaks for it", () => {
  assert.equal(said({ confidence: 0.49 }), "search low-score");
  assert.equal(said({ confidence: 0.5 }), "shown fine");
  assert.equal(said({ confidence: 0.3 }, { website: "works" }), "shown fine");
  assert.equal(said({ confidence: 0.3 }, { register: "public" }), "shown good-evidence");
});

test("keeps what may be listed twice in the search", () => {
  assert.equal(said({ isMaybeDouble: true }, evidence()), "search maybe-double");
});

test("knows good evidence", () => {
  assert.equal(said({}, { register: "public" }), "shown good-evidence");
  assert.equal(said({}, { website: "works", isAboutPlace: true }), "shown good-evidence");
  assert.equal(said({}, { website: "works" }), "shown fine");
});

test("says how sure it is", () => {
  assert.equal(sure(0.8), 0.8);
  assert.equal(sure(0.3, { website: "works" }), 0.5);
  assert.equal(sure(0.8, { register: "public" }), 0.9);
  assert.equal(sure(0.97, { register: "public" }), 0.97);
  assert.equal(sure(0.97, { missing: 2 }), 0.4);
  assert.equal(sure(0.97, {}, { status: "permanently_closed" }), 0);
});

// Moved here from `also-food.test.ts` in place-data.

const letIn = (name: string, categories: string[]) => isLetIn({ name, categories });

test("drops what isn't food from the added categories", () => {
  assert.ok(!letIn("Example Post Office", pizza));
  assert.ok(!letIn("PIZZA LOCKER", pizza));
  assert.ok(!letIn("Example Haulage", delivery));
  assert.ok(!letIn("Chip Cleaning", delivery));
  assert.ok(!letIn("Evri ParcelShop", delivery));
  assert.ok(letIn("The Old Post Office", ["food_and_drink", "bar", "pub"]));
  assert.equal(said({ name: "Pizza Locker", categories: pizza }), "removed not-food");
});

test("lets in a delivery service only when its name says what it cooks", () => {
  assert.ok(letIn("Example Tandoori", delivery));
  assert.ok(letIn("EXAMPLE PIZZA", delivery));
  assert.ok(!letIn("Example Veg Box", delivery));
  assert.ok(letIn("Example's", pizza));
  assert.equal(said({ name: "Example Tandoori", categories: delivery }), "shown fine");
  // Most of these are takeaways, but the name doesn't say so.
  assert.equal(said({ name: "Example Kitchen", categories: delivery }), "search maybe-not-food");
  assert.equal(said({ name: "Evri ParcelShop", categories: delivery }), "removed not-food");
  assert.equal(said({ name: "Example Couriers", categories: delivery }), "removed not-food");
});

test("lets in cake shops that are chains, never someone who may bake at home", () => {
  assert.ok(letIn("Cake Box Manchester", cakes));
  assert.ok(!letIn("Cakes by Someone", cakes));
  const shop = { kind: "Bakery", categories: cakes };
  assert.equal(said({ ...shop, name: "Cake Box Manchester" }), "shown fine");
  assert.equal(said({ ...shop, name: "Cakes by Someone" }), "removed maybe-home");
});

test("the register or a menu speaks for food, whatever the name of an added place says", () => {
  const menu = "https://cafe.example/menu";
  const shop = { name: "Cakes by Someone", kind: "Bakery", categories: cakes };
  for (const place of [{ name: "Example Kitchen", categories: delivery }, shop]) {
    assert.equal(said(place, { register: "public" }), "shown good-evidence");
    assert.equal(said(place, { menu }), "shown fine");
  }
  assert.equal(said(shop, { register: "home", menu }), "removed maybe-home");
});

test("a cake shop of a chain, or one that says it is a shop, isn't a home", () => {
  const shop = { name: "Example Patisserie", kind: "Bakery", categories: cakes };
  assert.equal(said(shop), "removed maybe-home");
  assert.equal(said(shop, { isChain: true }), "shown fine");
  assert.equal(said(shop, { saysShop: true }), "shown fine");
  assert.equal(said({ ...shop, name: "Post Office" }, { isChain: true }), "removed not-food");
});
