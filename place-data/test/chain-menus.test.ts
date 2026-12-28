import assert from "node:assert/strict";
import { test } from "node:test";
import { chainMenu } from "../src/chain-menus.ts";

test("knows the menu of a chain from the page of any branch", () => {
  const menu = "https://www.harvester.co.uk/menus/mainmenu";
  assert.equal(chainMenu("https://www.harvester.co.uk/restaurants/wales/somewhere"), menu);
  assert.equal(chainMenu("http://harvester.co.uk/"), menu);
  assert.equal(
    chainMenu("https://locations.wimpy.uk.com/somewhere.html"),
    "https://wimpy.uk.com/menus/anytime-meals",
  );
});

test("gives no menu to a website that only sounds like a chain", () => {
  assert.equal(chainMenu("https://theharvester.co.uk/"), undefined);
  assert.equal(chainMenu("https://harvester.co.uk.example.com/"), undefined);
  assert.equal(chainMenu("https://example.com/harvester.co.uk"), undefined);
});
