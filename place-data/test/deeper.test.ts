import assert from "node:assert/strict";
import { test } from "node:test";
import { deeperLink, deeperMenu, isAbout, type Whose } from "../src/deeper.ts";
import { readPage } from "../src/page.ts";

const site = "https://www.example.com/";
const place: Whose = {
  name: "Example Didsbury",
  town: "Manchester",
  street: "12 Wilmslow Road",
  postcode: "M20 2AA",
};
const link = (html: string, whose = [place], from = site) =>
  deeperLink(readPage(html, from), from, whose);
const pageOf = (html: string, from = site) => link(html, [place], from)?.address;

test("opens a page about eating there", () => {
  for (const says of [
    "Restaurant",
    "The Restaurant",
    "Dine with us",
    "Our Café",
    "Eating at the Bell",
  ]) {
    assert.equal(pageOf(`<a href="/about">About</a><a href="/x">${says}</a>`), `${site}x`, says);
  }
  assert.equal(pageOf(`<a href="/food-drink">The Bell Grill</a>`), `${site}food-drink`);
  // A furniture shop has one too, with prices.
  assert.equal(link(`<a href="/x">Dining</a>`)!.canBeMenu, false);
  assert.equal(link(`<a href="/x">Restaurant</a>`)!.canBeMenu, true);
});

test("opens no page without a good reason", () => {
  for (const html of [
    `<a href="/about">About us</a>`,
    `<a href="/shop/food">Food</a>`,
    `<a href="/gallery/restaurant">Restaurant</a>`,
    `<a href="/restaurant.jpg">Restaurant</a>`,
    `<a href="https://other.example.org/restaurant">Restaurant</a>`,
    `<a href="/restaurants">Our restaurants</a>`,
  ]) {
    assert.equal(link(html), undefined, html);
  }
  const html = `<a href="/restaurant">Restaurant</a>`;
  assert.equal(pageOf(html, `${site}branches/north`), undefined);
  assert.equal(pageOf(html, "https://www.just-eat.co.uk/"), undefined);
});

test("opens a branch only when one link names it, and only for a website of one place", () => {
  const html = `<a href="/didsbury">Didsbury</a><a href="/york">York</a>`;
  assert.deepEqual(link(html), { address: `${site}didsbury`, isBranch: true, canBeMenu: false });
  assert.equal(link(`<a href="/leeds">Leeds</a><a href="/york">York</a>`), undefined);
  assert.equal(
    link(`<a href="/a">Manchester Deansgate</a><a href="/b">Manchester Piccadilly</a>`),
    undefined,
  );
  assert.equal(link(html, [place, { ...place, postcode: "YO1 7HH" }]), undefined);
  assert.equal(link(html, [{ ...place, postcode: null }]), undefined);
  assert.equal(link(html, []), undefined);
});

test("believes that a page is about a place by its postcode, unless the front page has it too", () => {
  assert.ok(isAbout("<p>Manchester m20&nbsp;2aa</p>", "<p>Hello</p>", [place]));
  assert.ok(!isAbout("<p>Manchester M1 1AA</p>", "<p>Hello</p>", [place]));
  assert.ok(!isAbout("<p>M20 2AA</p>", "<p>M20 2AA, YO1 7HH</p>", [place]));
  assert.ok(!isAbout("<p>M20 2AA</p>", "<p>Hello</p>", []));
});

test("takes no menu that may be another branch's or another room's", () => {
  const front = readPage("", site);
  const menu = (html: string, home = front) =>
    deeperMenu(readPage(html, `${site}restaurant`), `${site}restaurant`, home, [place])?.address;
  assert.equal(menu(`<a href="/1.pdf">Our à la carte menu</a>`), `${site}1.pdf`);
  assert.equal(menu(`<a href="/1.pdf">Didsbury menu</a>`), `${site}1.pdf`);
  assert.equal(menu(`<a href="/1.pdf">Leeds menu</a>`), undefined);
  assert.equal(menu(`<a href="/1.pdf">Menu</a><a href="/2.pdf">Leeds menu</a>`), undefined);
  assert.equal(menu(`<a href="/1.pdf">View menu</a><a href="/2.pdf">View menu</a>`), undefined);
  assert.equal(menu(`<a href="/food">Food</a>`), undefined);
  const beers = readPage(`<a href="/tap">Our beers</a>`, site);
  assert.equal(menu(`<a href="/tap">Our menus</a>`, beers), undefined);
});
