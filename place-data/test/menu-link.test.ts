import assert from "node:assert/strict";
import { test } from "node:test";
import { menuLinks } from "../src/menu-link.ts";
import { readPage } from "../src/page.ts";

const site = "https://www.example.com/";
const found = (html: string, from = site) => menuLinks(readPage(html, from), from);

test("finds an ordinary menu link, a PDF or a page", () => {
  assert.deepEqual(found(`<a href="/our-menu">Our Menu</a>`), [`${site}our-menu`]);
  assert.deepEqual(found(`<a href="files/menu.pdf"><img alt="Menu"></a>`), [
    `${site}files/menu.pdf`,
  ]);
  assert.deepEqual(found(`<a href="/food" aria-label="View menu"><svg></svg></a>`), [
    `${site}food`,
  ]);
  assert.deepEqual(found(`<a href="https://files.example.org/a/menu.pdf">Menu</a>`), [
    "https://files.example.org/a/menu.pdf",
  ]);
});

test("puts the food menu before drinks, children's and Christmas", () => {
  const [best] = found(`
    <a href="/drinks-menu">Drinks menu</a><a href="/christmas-menu">Christmas menu</a>
    <a href="/kids-menu">Kids menu</a><a href="/food-menu">Food menu</a>`);
  assert.equal(best, `${site}food-menu`);
});

test("believes a page that tells search engines where its menu is", () => {
  const data = { "@type": "Restaurant", hasMenu: { "@type": "Menu", url: "/eat" } };
  const html = `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  assert.deepEqual(found(html), [`${site}eat`]);
  assert.deepEqual(found(`<script type="application/ld+json">{broken</script>`), []);
});

test("leaves out buttons, bookings and other sites", () => {
  for (const html of [
    `<a href="#">Menu</a>`,
    `<a href="#menu">Menu</a>`,
    `<a href="javascript:void(0)">Menu</a>`,
    `<a href="/">Menu</a>`,
    `<a href="${site}#menu">Menu</a>`,
    `<button>Menu</button>`,
    `<a href="/nav-menu">Toggle menu</a>`,
    `<a href="/set-menu-bookings">Set menu bookings</a>`,
    `<a href="/allergen-menu.pdf">Allergen menu</a>`,
    `<a href="https://designer.example.org/menus">Menus by Example Design</a>`,
    `<a href="/about">About us</a>`,
    `<script>document.write('<a href="/menu">Menu</a>')</script>`,
    `<a href="https://user:secret@www.example.com/menu">Menu</a>`,
  ]) {
    assert.deepEqual(found(html), [], html);
  }
});

test("looks for no menu on lists of many places", () => {
  assert.deepEqual(
    found(`<a href="/menu">Menu</a>`, "https://www.just-eat.co.uk/restaurants-x"),
    [],
  );
});

test("copes with a broken page", () => {
  assert.deepEqual(found(`<a href="/menu">Menu<a href="//">x<div`), [`${site}menu`]);
  assert.deepEqual(found(""), []);
});

test("copes with pages made to break it, quickly", () => {
  const started = Date.now();
  const many = JSON.stringify({ menu: Array.from({ length: 250_000 }, () => "a") });
  found(`<script type="application/ld+json">${many}</script>`);
  found("<b>".repeat(150_000) + "</i>".repeat(150_000));
  found(`<a href="/x">${"menu ".repeat(200_000)}`);
  assert.ok(Date.now() - started < 3000);
});
