import assert from "node:assert/strict";
import { test } from "node:test";
import { toFood, toKind } from "../src/kinds.ts";
import { instagramPage, tidy, tidyAll, toAddress, webAddress } from "../src/tidy.ts";
import { found } from "./fixtures.ts";

const kindCases: [string, string][] = [
  ["non_alcoholic_beverage_venue coffee_shop", "Coffee"],
  ["casual_eatery cafe", "Coffee"],
  ["alcoholic_beverage_venue bar pub", "Pub or bar"],
  ["casual_eatery gastropub", "Pub or bar"],
  ["non_alcoholic_beverage_venue tea_room", "Coffee"],
  ["non_alcoholic_beverage_venue smoothie_juice_bar", "Drinks"],
  ["non_alcoholic_beverage_venue bubble_tea_shop", "Drinks"],
  ["casual_eatery bakery", "Bakery"],
  ["casual_eatery bagel_shop", "Bakery"],
  ["casual_eatery dessert_shop cupcake_shop", "Bakery"],
  ["casual_eatery dessert_shop pie_shop", "Bakery"],
  ["casual_eatery candy_store", "Sweets and desserts"],
  ["casual_eatery candy_store chocolatier", "Sweets and desserts"],
  ["casual_eatery dessert_shop", "Sweets and desserts"],
  ["casual_eatery dessert_shop gelato_shop", "Sweets and desserts"],
  ["casual_eatery dessert_shop donut_shop", "Sweets and desserts"],
  ["restaurant seafood_restaurant fish_and_chips_restaurant", "Takeaway"],
  ["restaurant asian_restaurant", "Restaurant"],
  ["a_category_overture_adds_later", "Restaurant"],
];
for (const [categories, kind] of kindCases) {
  test(`sorts "${categories}" as ${kind}`, () => {
    assert.equal(toKind(["food_and_drink", ...categories.split(" ")]), kind);
  });
}

const foodCases: [string, string | undefined][] = [
  ["restaurant asian_restaurant south_asian_restaurant indian_restaurant", "indian"],
  [
    "restaurant asian_restaurant east_asian_restaurant japanese_restaurant sushi_restaurant",
    "sushi",
  ],
  ["restaurant asian_restaurant chinese_restaurant dim_sum_restaurant", "chinese"],
  ["restaurant seafood_restaurant fish_and_chips_restaurant", "fish_and_chips"],
  ["restaurant middle_eastern_restaurant turkish_restaurant doner_kebab_restaurant", "kebabs"],
  ["casual_eatery dessert_shop gelato_shop", "ice_cream"],
  ["casual_eatery dessert_shop pie_shop", undefined],
  ["restaurant asian_restaurant", undefined],
  ["alcoholic_beverage_venue bar pub", undefined],
  ["restaurant", undefined],
  ["a_category_overture_adds_later", undefined],
];
for (const [categories, food] of foodCases) {
  test(`finds ${food ?? "no food"} in "${categories}"`, () => {
    assert.equal(toFood(["food_and_drink", ...categories.split(" ")]), food);
  });
}

test("writes a short address that reads well", () => {
  assert.equal(toAddress(found()), "1 Example Street, Manchester");
  assert.equal(
    toAddress(found({ street: "13a EXAMPLE STREET", town: "STOKE-ON-TRENT" })),
    "13a Example Street, Stoke-On-Trent",
  );
  assert.equal(toAddress(found({ street: "2A ST JOHN'S RD" })), "2a St John's Rd, Manchester");
  assert.equal(
    toAddress(found({ street: "1 Example Street,\nManchester" })),
    "1 Example Street, Manchester",
  );
});

test("leaves out the town only when the street already says it", () => {
  const at = (street: string, town: string) => toAddress(found({ street, town }));
  assert.equal(at("5 Canterbury Road", "Bury"), "5 Canterbury Road, Bury");
  assert.equal(at("12 Bath Road", "Bath"), "12 Bath Road, Bath");
  assert.equal(at("Unit 3, Bath Road", "Bath"), "Unit 3, Bath Road, Bath");
  assert.equal(at("1 Example Street Bath", "Bath"), "1 Example Street Bath");
  assert.equal(at("1 Example Street, Bath, Somerset", "Bath"), "1 Example Street, Bath, Somerset");
  assert.equal(at("1 Example Street, Bath BA1 1AA", "Bath"), "1 Example Street, Bath BA1 1AA");
});

test("drops quote marks around a street", () => {
  const street = '"Basement, 1 Example Street"';
  assert.equal(toAddress(found({ street })), "Basement, 1 Example Street, Manchester");
});

test("copes with missing parts of an address", () => {
  assert.equal(toAddress(found({ street: null })), "Manchester, M1 1AA");
  assert.equal(toAddress(found({ street: "", postcode: "" })), "Manchester");
  assert.equal(toAddress(found({ town: null })), "1 Example Street");
  assert.equal(toAddress(found({ street: null, town: null, postcode: null })), "");
});

test("lets through only ordinary web addresses", () => {
  for (const bad of [
    null,
    "",
    "not a link",
    "javascript:alert(1)",
    "ftp://example.com/",
    "file:///etc/passwd",
    "tel:+441610000000",
    "https://someone:secret@example.com/",
    "https://example.com:8080/",
    "http://localhost/",
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://[::1]/",
    "http://169.254.169.254/latest",
    "https://intranet/",
    `https://example.com/${"a".repeat(400)}`,
  ]) {
    assert.equal(webAddress(bad), undefined, String(bad));
  }
  assert.equal(webAddress(" HTTP://Example.com "), "http://example.com/");
  assert.equal(webAddress("https://example.com:443/#menu"), "https://example.com/");
});

test("drops what only says where a click came from", () => {
  assert.equal(webAddress("https://example.com/?utm_source=maps&fbclid=1"), "https://example.com/");
  assert.equal(webAddress("https://example.com/?store=7&utm_a=b"), "https://example.com/?store=7");
});

test("finds someone's own page on Instagram", () => {
  const cases: [string, string | undefined][] = [
    ["https://www.instagram.com/Example_Cafe/?hl=en", "https://www.instagram.com/example_cafe"],
    ["https://www.instagram.com/p/abc123/", undefined],
    ["https://www.instagram.com/", undefined],
    ["https://notinstagram.com/example", undefined],
    ["https://www.facebook.com/example", undefined],
  ];
  for (const [text, address] of cases) assert.equal(instagramPage(text), address, text);
});

test("keeps Instagram, and never takes a Facebook page for a website", () => {
  const linksOf = (websites: string[], socials: string[] = []) => {
    const { website, instagram, hasSocial } = tidy(found({ websites, socials }));
    return { website, instagram, hasSocial };
  };
  const instagram = "https://www.instagram.com/example";
  assert.deepEqual(
    linksOf(
      ["https://www.facebook.com/example", "https://example.com/"],
      ["https://www.facebook.com/123456", instagram],
    ),
    { website: "https://example.com/", instagram, hasSocial: true },
  );
  assert.deepEqual(linksOf([instagram]), { website: undefined, instagram, hasSocial: true });
  assert.deepEqual(linksOf(["https://facebook.com/example"]), {
    website: undefined,
    instagram: undefined,
    hasSocial: true,
  });
  assert.equal(linksOf(["https://example.com/"], ["not a link"]).hasSocial, false);
});

test("tidies a whole place, and leaves out what it doesn't have", () => {
  const place = found({
    id: "same",
    name: " Test \n Café ",
    street: '"1  EXAMPLE STREET"',
    postcode: "m11aa",
    websites: [],
    phones: [],
  });
  assert.deepEqual(tidy(place), {
    id: "same",
    name: "Test Café",
    kind: "Coffee",
    address: "1 Example Street, Manchester",
    street: "1 Example Street",
    postcode: "M1 1AA",
    longitude: -2.2374,
    latitude: 53.4809,
    categories: ["food_and_drink", "casual_eatery", "cafe"],
    confidence: 0.9,
    status: "open",
    sources: 2,
    hasSocial: false,
  });
  assert.equal(tidy(found({ categories: ["food_and_drink", "thai_restaurant"] })).food, "thai");
});

test("writes a postcode in one way", () => {
  const written = (postcode: string | null) => tidy(found({ postcode })).postcode;
  for (const same of ["SW1A 1AA", "sw1a1aa", " SW1A  1AA "])
    assert.equal(written(same), "SW1A 1AA");
  assert.equal(written("M1"), "M1");
  assert.equal(written(null), "");
});

test("writes a phone number in one way", () => {
  const written = (...phones: string[]) => tidy(found({ phones })).phone;
  for (const same of [
    "0161 496 0000",
    "+441614960000",
    "+44 (0)161 496 0000",
    "+4401614960000",
    "0044 161 496 0000",
    "44 161 496 0000",
    "161 496 0000",
    "0161 496 0000 ext. 12",
    "0161 496 0000 / 0161 496 0001",
  ]) {
    assert.equal(written(same), "+441614960000", same);
  }
  assert.equal(written("+33 1 99 00 00 00"), "+33199000000");
});

test("skips what isn't a phone number", () => {
  const written = (...phones: string[]) => tidy(found({ phones })).phone;
  for (const junk of ["", "n/a", "12345", "00000000000", "+44 1111111111", "1".repeat(20)]) {
    assert.equal(written(junk), undefined, junk);
  }
  assert.equal(written("12345", "0161 496 0000"), "+441614960000");
});

test("drops control characters and invisible ones from names and addresses", () => {
  const { name, address } = tidy(
    found({
      name: "\u200eTest\u0000 Ca\u00adf\u00e9\u200b\u200d\tand\nBar\u0085\ufeff",
      street: "1 Example\u202e Street\u0007",
      town: "Man\u2066chester",
    }),
  );
  assert.equal(name, "Test Caf\u00e9 and Bar");
  assert.equal(address, "1 Example Street, Manchester");
});

test("keeps the invisible characters that emoji and other scripts need", () => {
  const names = [
    // A cook: two emoji and a joiner.
    "Test \u{1f469}\u200d\u{1f373}",
    // The flag of England, spelled with tags.
    "Test \u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}",
    // Sinhala and Persian.
    "\u0dc1\u0dca\u200d\u0dbb\u0dd3",
    "\u0645\u06cc\u200c\u0634",
  ];
  for (const name of names) assert.equal(tidy(found({ name })).name, name);
});

test("cuts a long name or address to 500 characters, never through an emoji", () => {
  const long = tidy(found({ name: `${"a".repeat(499)}\u{1f355}`, street: "b".repeat(600) }));
  assert.equal(long.name, "a".repeat(499));
  assert.equal(long.address.length, 500);
});

test("leaves out a place whose name is empty once tidied", () => {
  const places = [found({ id: "blank", name: "\u200b\u200d \u0001" }), found({ id: "named" })];
  assert.deepEqual(
    tidyAll(places).map(({ id }) => id),
    ["named"],
  );
});

test("refuses a site's name that would crash Node when the address is changed", () => {
  for (const host of ["a.example.\u00e9xn--caf-dma", "a.example.%C3%A9xn--caf-dma"]) {
    for (const rest of ["/", "/#menu", "/?utm_source=a&id=1", "/?"]) {
      assert.equal(webAddress(`https://${host}${rest}`), undefined);
    }
  }
});

test("takes away what follows #, tracking names and an empty question mark", () => {
  const cases = [
    ["https://cafe.example/a#b?c", "https://cafe.example/a"],
    ["https://cafe.example/?q=a+b%20c#top", "https://cafe.example/?q=a+b%20c"],
    ["https://cafe.example/?utm_source=x&q=a%20b", "https://cafe.example/?q=a+b"],
    ["https://cafe.example/?fbclid=x", "https://cafe.example/"],
    ["https://cafe.example/menu?", "https://cafe.example/menu"],
    ["https://cafe.example/?a=??", "https://cafe.example/"],
    ["https://caf\u00e9.example/cr\u00e8me", "https://xn--caf-dma.example/cr%C3%A8me"],
  ];
  for (const [from, to] of cases) assert.equal(webAddress(from), to);
});

test("a name of only dots is nobody's page on Instagram", () => {
  assert.equal(instagramPage("https://instagram.com/..."), undefined);
  assert.equal(instagramPage("https://instagram.com/._."), "https://www.instagram.com/._.");
});
