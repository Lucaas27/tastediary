import assert from "node:assert/strict";
import { test } from "node:test";
import { withoutJunk } from "../src/also-food.ts";
import { toFood, toKind } from "../src/place.ts";
import { place } from "./fixtures.ts";

const pizza = [
  "lifestyle_services",
  "food_service",
  "food_delivery_service",
  "pizza_delivery_service",
];
const delivery = pizza.slice(0, 3);
const cakes = ["shopping", "food_and_beverage_store", "patisserie_cake_shop"];
const pub = ["food_and_drink", "alcoholic_beverage_venue", "bar", "pub"];

const kept = (name: string, categories: string[]) =>
  withoutJunk([place({ name, categories })]).length === 1;

test("knows what the added categories are", () => {
  assert.equal(toKind(pizza), "Takeaway");
  assert.equal(toFood(pizza), "pizza");
  assert.equal(toKind(delivery), "Takeaway");
  assert.equal(toFood(delivery), undefined);
  assert.equal(toKind(cakes), "Bakery");
});

test("drops what isn't food, but only from the added categories", () => {
  assert.ok(!kept("Example Post Office", pizza));
  assert.ok(!kept("PIZZA LOCKER", pizza));
  assert.ok(!kept("Example Haulage", delivery));
  assert.ok(!kept("Chip Cleaning", delivery));
  assert.ok(!kept("Evri ParcelShop", delivery));
  assert.ok(kept("The Old Post Office", pub));
});

test("lets in a delivery service only when its name says what it cooks", () => {
  assert.ok(kept("Example Tandoori", delivery));
  assert.ok(kept("EXAMPLE PIZZA", delivery));
  assert.ok(!kept("Example Veg Box", delivery));
  assert.ok(kept("Example's", pizza));
});

test("lets in cake shops that are chains, never someone who may bake at home", () => {
  assert.ok(kept("Cake Box Manchester", cakes));
  assert.ok(!kept("Cakes by Someone", cakes));
  assert.ok(!kept("Cake Box Manchester", [...cakes, "custom_cakes_shop"]));
});

test("doesn't add a place we have already within about 100 metres", () => {
  const ours = place({ name: "The Example Pizza" });
  const at = (metres: number) =>
    place({ name: "Example Pizza", categories: pizza, latitude: ours.latitude + metres / 111_195 });
  assert.equal(withoutJunk([at(80), ours]).length, 1);
  assert.equal(withoutJunk([at(300), ours]).length, 2);
  assert.equal(withoutJunk([at(300), at(310)]).length, 1);
});
