import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import type { Links } from "../../app/src/link-format.ts";
import { squareAt } from "../../app/src/squares.ts";
import { build, buildRows } from "../src/build.ts";
import { countries, type PublishedCountry } from "../src/countries.ts";
import { credits, creditsFor } from "../src/credits.ts";
import { cleanLinks } from "../src/links.ts";
import { cleanRow } from "../src/place.ts";
import { clean, place } from "./fixtures.ts";

const now = new Date("2026-12-28T04:00:00Z");
const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

test("the way from Overture makes the very same files as before clean lists", () => {
  const extras: [changes: Parameters<typeof place>[0], links: Links][] = [
    [{ id: "plain" }, {}],
    [
      { id: "food", categories: ["food_and_drink", "restaurant", "thai_restaurant"] },
      { website: "https://thai.example/", menu: "https://thai.example/menu" },
    ],
    [
      { id: "exact", categories: ["food_and_drink", "casual_eatery", "candy_store"] },
      { instagram: "https://www.instagram.com/sweets" },
    ],
    [
      {
        id: "all",
        name: "Gelato  Così",
        categories: ["food_and_drink", "casual_eatery", "dessert_shop", "gelato_shop"],
        street: "2 EXAMPLE STREET",
        confidence: 0.12345,
      },
      {
        website: "http://gelato.example/caf\u00e9",
        menu: "https://menus.example/gelato.pdf",
        instagram: "https://www.instagram.com/gelato",
      },
    ],
    [{ id: "far", latitude: 55.123456, longitude: -1.654321 }, { menu: "https://far.example/m" }],
  ];
  const links = new Map(extras.map(([{ id } = {}, own]) => [id, own]));
  const built = build(
    extras.map(([changes]) => place(changes)),
    "2026-12-16.0",
    ({ id }) => links.get(id)!,
    now,
  );
  // Of the opened files: compressed bytes can differ between a Mac and Linux.
  const files = [...built.files].map(([square, file]) => [square, sha256(gunzipSync(file))]);
  assert.deepEqual(
    {
      ...Object.fromEntries(files),
      links: sha256(built.links.lines),
      "links-index": sha256(built.links.index),
      about: sha256(JSON.stringify(built.about)),
    },
    {
      "4045-2650": "0b31eda906ab44cd5ab3b0fae8f49adfe4d9b8362cf41eae82075edb67625401",
      "4058-2586": "e36e51b2ec5639b8be2c16546bb2b25f1267f1bb4e7f1599f28bbc7195a66523",
      links: "9e7085abde566a39a30cc18df9e51dbb258c02ca14e25d76d82fb6b8d545416c",
      "links-index": "466983e5912f3a2f95b682981866159d5bedce8062407982685c432ff9d2c199",
      about: "14bea5fcffd2b48556d0fc53737b004342f2fc5aa0ad68ec96c7e87f4023ce01",
    },
  );
});

test("clean places make the same files as the same places from Overture", () => {
  const website = "https://cafe.example/";
  const one = clean({ website });
  const two = clean({ latitude: 55, kind: "Sweets and desserts", food: "desserts" });
  const rows = [one, two].map((each) => cleanRow(each, cleanLinks(each)));
  const fromOverture = build(
    [
      place({ id: one.id }),
      place({ id: two.id, latitude: 55, categories: ["food_and_drink", "dessert_shop"] }),
    ],
    "2026-12-16.0",
    ({ id }) => (id === one.id ? { website } : {}),
    now,
  );
  assert.deepEqual(buildRows(rows, "2026-12-16.0", { now }), fromOverture);
});

test("puts a place in the square of its own position, and says which lists it came from", () => {
  const row = cleanRow(clean({ longitude: -1.5 }), {});
  const lists = { GB: { list: "2026-12-28-0400", release: "r", made: "m", places: 1 } };
  const { rows, about } = buildRows([row], "r", {
    now,
    credits: creditsFor([countries.GB!]),
    countries: lists,
  });
  assert.deepEqual([...rows], [[squareAt({ longitude: -1.5, latitude: 53.4809 }), [row]]]);
  assert.deepEqual(about.countries, lists);
  assert.deepEqual(about.credits, creditsFor([countries.GB!]));
  assert.ok(!("countries" in buildRows([row], "r").about));
});

test("the links are those of the list, unless the website's owner asked for something else", () => {
  const links = {
    website: "https://www.cafe.example/",
    menu: "https://www.cafe.example/menu",
    instagram: "https://www.instagram.com/cafe",
  };
  const cafe = clean(links);
  assert.deepEqual(cleanLinks(cafe), links);
  assert.deepEqual(cleanLinks(cafe, { "cafe.example": "no links" }), {});
  const menu = "https://www.cafe.example/food";
  assert.deepEqual(cleanLinks(cafe, { "cafe.example": { menu } }), { ...links, menu });
  const website = "https://new.example/";
  assert.deepEqual(cleanLinks(cafe, { "cafe.example": { website } }), { ...links, website });
});

test("a chain's menu is there when the list has none, and no menu goes without a website", () => {
  const website = "https://www.zizzi.co.uk/leeds";
  assert.deepEqual(cleanLinks(clean({ website })), {
    website,
    menu: "https://www.zizzi.co.uk/menus",
  });
  const menu = "https://www.zizzi.co.uk/leeds/menu";
  assert.deepEqual(cleanLinks(clean({ website, menu })), { website, menu });
  assert.deepEqual(cleanLinks(clean({ menu })), {});
});

test("the register is credited only in files made from a list of a country that has one", () => {
  const words =
    "Contains public sector information licensed under the Open Government Licence v3.0.";
  const uk = creditsFor([countries.GB!]);
  assert.equal(uk.text, `${credits.text} ${words}`);
  assert.deepEqual(uk.licences, [
    ...credits.licences,
    "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
  ]);
  const without: PublishedCountry = { ...countries.GB!, code: "ZZ", hasRegister: false };
  assert.deepEqual(creditsFor([without]), credits);
  assert.deepEqual(creditsFor([without, countries.GB!]), uk);
  assert.ok(!credits.text.includes("public sector"));
  assert.equal(credits.licences.length, 3);
});
