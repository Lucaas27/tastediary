import assert from "node:assert/strict";
import { test } from "node:test";
import { packLinks, readLinks, type Links } from "../../app/src/link-format.ts";
import { linksOf, phoneNumber, socialAddress, webAddress } from "../src/links.ts";

const none = { websites: null, phones: null, socials: null };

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
    [{ phone: "+441610000000" }, ["", "", "1610000000"]],
    [{ phone: "+35312345678" }, ["", "", "+35312345678"]],
    [{ social: "https://www.facebook.com/123456" }, ["", "", "", "123456"]],
    [{ social: "https://www.instagram.com/example" }, ["", "", "", "@example"]],
  ];
  for (const [links, packed] of cases) {
    assert.deepEqual(packLinks(links), packed);
    assert.deepEqual(readLinks(JSON.parse(JSON.stringify(packed ?? null))), links);
  }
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

test("finds someone's own page on Instagram or Facebook", () => {
  const cases: [string, string | undefined][] = [
    ["https://facebook.com/123456789", "https://www.facebook.com/123456789"],
    ["http://m.facebook.com/example.cafe/?ref=x", "https://www.facebook.com/example.cafe"],
    ["https://www.facebook.com/pages/Example/123456789", "https://www.facebook.com/123456789"],
    ["https://www.facebook.com/profile.php?id=123456789", "https://www.facebook.com/123456789"],
    ["https://www.facebook.com/p/Example-Cafe-123456789/", "https://www.facebook.com/123456789"],
    ["https://www.instagram.com/Example_Cafe/?hl=en", "https://www.instagram.com/example_cafe"],
    ["https://www.instagram.com/p/abc123/", undefined],
    ["https://www.facebook.com/", undefined],
    ["https://www.facebook.com/groups/123", undefined],
    ["https://www.facebook.com/sharer.php?u=x", undefined],
    ["https://notfacebook.com/example", undefined],
    ["https://twitter.com/example", undefined],
  ];
  for (const [text, address] of cases) assert.equal(socialAddress(text), address, text);
});

test("keeps British and Irish numbers that don't cost extra", () => {
  assert.equal(phoneNumber("+44 (161) 000-0000"), "+441610000000");
  assert.equal(phoneNumber("+353 1 234 5678"), "+35312345678");
  for (const bad of [
    "+449110000000",
    "+447000000000",
    "+2030000000",
    "0161 000 0000",
    "+44",
    null,
  ]) {
    assert.equal(phoneNumber(bad), undefined, String(bad));
  }
});

test("prefers Instagram, and never shows a Facebook page as a website", () => {
  assert.deepEqual(
    linksOf({
      websites: ["https://www.facebook.com/example"],
      phones: [null, "+441610000000"],
      socials: ["https://www.facebook.com/123456", "https://www.instagram.com/example"],
    }),
    { phone: "+441610000000", social: "https://www.instagram.com/example" },
  );
  assert.deepEqual(linksOf({ ...none, websites: ["https://facebook.com/example"] }), {
    social: "https://www.facebook.com/example",
  });
  assert.deepEqual(linksOf(none), {});
});

test("does what the owner of a website asked", () => {
  const place = {
    ...none,
    websites: ["https://www.example.com/town"],
    phones: ["+441610000000"],
    socials: ["https://www.instagram.com/example"],
  };
  assert.deepEqual(linksOf(place, { "example.com": "no links" }), {});
  const right = "https://example.org/";
  assert.equal(linksOf(place, { "example.com": { website: right } }).website, right);
  assert.equal(linksOf(place, { "ample.com": "no links" }).website, "https://www.example.com/town");
});
