import assert from "node:assert/strict";
import { test } from "node:test";
import { packLinks, readLinks, type Links } from "../../app/src/link-format.ts";
import { instagramPage, linksOf, webAddress } from "../src/links.ts";

const none = { websites: null, socials: null };

test("writes links short, and reads the same ones back", () => {
  const cases: [Links, unknown][] = [
    [{}, undefined],
    [{ website: "https://www.example.com/" }, ["www.example.com"]],
    [{ website: "http://example.com/a/" }, ["http://example.com/a/"]],
    [
      { website: "https://example.com/town", menu: "https://example.com/menu.pdf" },
      ["example.com/town", "/menu.pdf"],
    ],
    [
      { website: "http://example.com/", menu: "https://files.example.org/menu.pdf" },
      ["http://example.com/", "files.example.org/menu.pdf"],
    ],
    [
      { website: "https://example.com/", menu: "http://example.com/menu" },
      ["example.com", "http://example.com/menu"],
    ],
    [{ instagram: "https://www.instagram.com/example" }, ["", "", "", "@example"]],
  ];
  for (const [links, packed] of cases) {
    assert.deepEqual(packLinks(links), packed);
    assert.deepEqual(readLinks(JSON.parse(JSON.stringify(packed ?? null))), links);
  }
});

test("reads no phone number or Facebook page from older files", () => {
  assert.deepEqual(readLinks(["example.com", "", "1610000000", "123456"]), {
    website: "https://example.com/",
  });
});

test("reads nothing from what it doesn't understand", () => {
  for (const odd of [null, undefined, 7, "example.com", {}, [], [7, null, {}], ["", "/menu"]]) {
    assert.deepEqual(readLinks(odd), {});
  }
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

test("keeps Instagram, and never shows a Facebook page as a website", () => {
  assert.deepEqual(
    linksOf({
      websites: ["https://www.facebook.com/example", "https://example.com/"],
      socials: [null, "https://www.facebook.com/123456", "https://www.instagram.com/example"],
    }),
    { website: "https://example.com/", instagram: "https://www.instagram.com/example" },
  );
  assert.deepEqual(linksOf({ ...none, websites: ["https://www.instagram.com/example"] }), {
    instagram: "https://www.instagram.com/example",
  });
  assert.deepEqual(linksOf({ ...none, websites: ["https://facebook.com/example"] }), {});
  assert.deepEqual(linksOf(none), {});
});

test("does what the owner of a website asked", () => {
  const place = {
    ...none,
    websites: ["https://www.example.com/town"],
    socials: ["https://www.instagram.com/example"],
  };
  assert.deepEqual(linksOf(place, { "example.com": "no links" }), {});
  const right = "https://example.org/";
  assert.equal(linksOf(place, { "example.com": { website: right } }).website, right);
  assert.equal(linksOf(place, { "ample.com": "no links" }).website, "https://www.example.com/town");
});
