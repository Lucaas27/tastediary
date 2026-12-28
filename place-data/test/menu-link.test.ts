import assert from "node:assert/strict";
import { test } from "node:test";
import { isTriedMenu, looksLikeMenu, menuLinks, menuToTry } from "../src/menu-link.ts";
import { readPage } from "../src/page.ts";

const site = "https://www.example.com/";
const linksOn = (html: string, from = site) => menuLinks(readPage(html, from), from);
/** Only what the page itself calls a menu. */
const found = (html: string, from = site) =>
  linksOn(html, from).flatMap(({ address, isGuess }) => (isGuess ? [] : address));
const guessed = (html: string, from = site) =>
  linksOn(html, from).flatMap(({ address, isGuess }) => (isGuess ? address : []));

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

test("finds a meal in the folder of the menus, and the only menu when it starts at the coffees", () => {
  assert.deepEqual(found(`<a href="/menu/a-la-carte/">À la carte</a>`), [
    `${site}menu/a-la-carte/`,
  ]);
  assert.deepEqual(found(`<a href="/menu/coffee">Menu</a>`), [`${site}menu/coffee`]);
  assert.deepEqual(found(`<a href="/menu/coffee">Coffee</a><a href="/wine-menu">Wine</a>`), []);
  assert.deepEqual(found(`<a href="/menu/coffee">Menu</a><a href="/food-menu">Food menu</a>`), [
    `${site}food-menu`,
    `${site}menu/coffee`,
  ]);
});

test("isn't put off by the name of a pub, or by a whole card that is one link", () => {
  assert.deepEqual(found(`<a href="/pubs/the-old-bell/menu">Menu</a>`), [
    `${site}pubs/the-old-bell/menu`,
  ]);
  const card = "A selection of what our kitchen made this week, to book or to take home with you";
  assert.deepEqual(found(`<a href="/town/menu.html">${card}</a>`), [`${site}town/menu.html`]);
  assert.deepEqual(found(`<a href="/news/menu-prize">${card}</a>`), []);
});

test("only guesses at other words and other sites, and at two at most", () => {
  for (const says of ["Food", "Our food", "Food &amp; Drink", "Eat & drink", "À la carte"]) {
    assert.deepEqual(guessed(`<a href="/x">${says}</a>`), [`${site}x`], says);
    assert.deepEqual(found(`<a href="/x">${says}</a>`), [], says);
  }
  for (const says of ["View menu", "Order online", "Discover all menus"]) {
    const html = `<a href="https://orders.example.org/here">${says}</a>`;
    assert.deepEqual(guessed(html), ["https://orders.example.org/here"], says);
    assert.deepEqual(found(html), [], says);
  }
  assert.equal(
    guessed(`<a href="/a">Food</a><a href="/b">Eat</a><a href="/c">Dinner</a>`).length,
    2,
  );
});

test("doesn't guess at lists of places, shops, news or one branch of many", () => {
  for (const html of [
    `<a href="https://www.facebook.com/example">Menu</a>`,
    `<a href="https://deliveroo.co.uk/menu/town/example">Menu</a>`,
    `<a href="/collections/tea">Order online</a>`,
    `<a href="/blog/food">Food</a>`,
    `<a href="/jobs">Food</a>`,
    `<a href="/order/north">Order now</a><a href="/order/south">Order now</a>`,
    `<a href="/drinks">Drinks</a><a href="/food-for-life">Food for life</a>`,
  ]) {
    assert.deepEqual(linksOn(html), [], html);
  }
});

test("believes a guess only when its page shows a menu", () => {
  const home = readPage(`<a href="/food">Food</a><a href="/old.pdf">Menu</a>`, site);
  const looks = (html: string, says = "food", address = `${site}food`) =>
    looksLikeMenu(readPage(html, address), { address, says, isGuess: true }, home);
  assert.ok(looks("<p>Soup £5</p>".repeat(8)));
  assert.ok(looks("<title>Our menus</title>"));
  assert.ok(looks(`<a href="/files/1.pdf">Menu</a>`));
  assert.ok(looks(`<a href="/our-menu">See the menu</a>`));
  assert.ok(!looks("<title>Food</title><p>We love food. Two courses £20</p>"));
  // On every page of the site, so it says nothing about this one.
  assert.ok(!looks(`<a href="/old.pdf">Menu</a>`));
  // Lunches for offices, on a page to order from.
  assert.ok(!looks(`<a href="/files/1.pdf">Menu</a>`, "order online"));
  // Drawn later by a program, on a site that only shows menus.
  assert.ok(looks("<script></script>", "menu", "https://example.square.site/"));
  assert.ok(!looks("<script></script>", "order online", "https://example.square.site/"));
});

/** The shape of a page that is drawn by a program, which names it for itself. */
const drawn = (name: string, title = "Example") =>
  `<title>${title}</title><script>const routes = {"admin.menus": "admin/menus"}</script>
  <div id="app" data-page="{&quot;component&quot;:&quot;${name}&quot;,&quot;props&quot;:{}}"></div>`;

test("tries one address on a front page without links, and on no other page", () => {
  const tries = (html: string, from = site) => menuToTry(readPage(html, from), from);
  assert.deepEqual(linksOn(drawn("Home/index")), []);
  assert.equal(tries(drawn("Home/index")), `${site}menu`);
  assert.equal(tries(`${drawn("Home/index")}<a href="/about">About</a>`), undefined);
  assert.equal(tries("<p>Coming soon</p>"), undefined);
  assert.equal(tries(drawn("Home/index"), `${site}places/example`), undefined);
  assert.equal(tries(drawn("Home/index"), "https://www.just-eat.co.uk/"), undefined);
});

test("knows a menu it tried from a site that gives every address the same page", () => {
  const home = readPage(drawn("Home/index"), site);
  const isMenu = (html: string, address = `${site}menu`) =>
    isTriedMenu(readPage(html, address), address, home);
  assert.ok(isMenu(drawn("Menu/index")));
  assert.ok(isMenu(drawn("Pages/OurMenu")));
  assert.ok(isMenu("<title>Menu | Example</title>"));
  assert.ok(isMenu("<p>Soup £5</p>".repeat(8)));
  assert.ok(!isMenu(drawn("Home/index")));
  assert.ok(!isMenu(drawn("Admin/Menus")));
  assert.ok(!isMenu(drawn("Menu/index"), site));
  const alike = readPage(drawn("Home/index", "Example, menu and bookings"), site);
  assert.ok(!isTriedMenu(alike, `${site}menu`, alike));
});
