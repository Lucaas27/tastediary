import assert from "node:assert/strict";
import { test } from "node:test";
import { readRobots } from "../src/robots.ts";

test("follows the rules for everyone when there are none for us", () => {
  const robots = readRobots(
    "User-agent: other\nDisallow: /\n\nUser-agent: *\nDisallow: /private\n",
  );
  assert.ok(robots.allows("/"));
  assert.ok(!robots.allows("/private/menu"));
});

test("follows our own rules instead when we are named", () => {
  const robots = readRobots(
    "User-agent: *\nDisallow:\n\nUser-Agent: TasteDiaryBot\nDisallow: / # all",
  );
  assert.ok(!robots.allows("/"));
});

test("shares rules between names that follow each other", () => {
  assert.ok(!readRobots("User-agent: a\nUser-agent: *\nDisallow: /").allows("/"));
});

test("lets the longest rule decide, and allow win a draw", () => {
  const robots = readRobots("User-agent: *\nDisallow: /\nAllow: /menu\nDisallow: /menu/old\n");
  assert.ok(!robots.allows("/"));
  assert.ok(robots.allows("/menu"));
  assert.ok(!robots.allows("/menu/old"));
  assert.ok(readRobots("User-agent: *\nDisallow: /a\nAllow: /a").allows("/a"));
});

test("reads stars and ends", () => {
  const robots = readRobots("User-agent: *\nDisallow: /*.pdf$\nDisallow: /*?order=\nDisallow: /x$");
  assert.ok(!robots.allows("/files/menu.pdf"));
  assert.ok(robots.allows("/files/menu.pdf?a=1"));
  assert.ok(!robots.allows("/shop?order=1"));
  assert.ok(!robots.allows("/x"));
  assert.ok(robots.allows("/x/y"));
});

test("reads how long to wait", () => {
  assert.equal(readRobots("User-agent: *\nCrawl-delay: 5").delay, 5);
  assert.equal(readRobots("User-agent: *\nCrawl-delay: soon").delay, 0);
});

test("copes with nonsense, quickly", () => {
  assert.ok(readRobots("<html>not found</html>").allows("/"));
  const started = Date.now();
  readRobots(`User-agent: *\nDisallow: /${"*a".repeat(5000)}$`).allows(`/${"a".repeat(5000)}b`);
  assert.ok(Date.now() - started < 1000);
});
