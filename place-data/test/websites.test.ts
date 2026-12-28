import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bucket } from "../src/bucket.ts";
import {
  emptyMemory,
  learn,
  readLooks,
  recall,
  remember,
  shown,
  whatIsWrong,
  type Look,
} from "../src/websites.ts";

const url = "http://example.com/";
const asked = new Set([url]);
const menu = "https://example.com/menu";
const works: Look = { url, found: "works", to: "https://example.com/", menu };
const only = (found: Look["found"]): Look => ({ url, found });

/** What is shown after these looks, each on a day of its own unless it says so. */
function after(...looks: (Look | [Look, day: string])[]) {
  let memory = emptyMemory();
  for (const [index, one] of looks.entries()) {
    const [look, day] = Array.isArray(one) ? one : [one, `2027-0${index + 1}-28`];
    memory = learn(memory, [look], day, asked);
  }
  return shown({ website: url, instagram }, memory);
}
const instagram = "https://www.instagram.com/example";
const today = "2027-01-29";
/** What a check that finished writes. */
const file = (...lines: string[]) => [`{"day":"2027-01-28"}`, ...lines, `{"done":true}`].join("\n");

test("shows a website that works, and its menu", () => {
  assert.deepEqual(after(works), { website: "https://example.com/", menu, instagram });
});

test("shows no website that nobody has looked at", () => {
  assert.deepEqual(after(), { instagram });
  assert.equal(after(only("unsure")).website, url);
});

test("drops a name that no longer exists at once, and shows it again if it comes back", () => {
  assert.deepEqual(after(works, only("gone")), { instagram });
  assert.equal(after(only("gone"), works).menu, menu);
});

test("drops a website only after it fails on two different days", () => {
  const good = after(works);
  assert.deepEqual(after(works, only("failed")), good);
  assert.deepEqual(
    after(works, [only("failed"), "2027-02-28"], [only("failed"), "2027-02-28"]),
    good,
  );
  assert.deepEqual(after(works, only("failed"), only("failed")), { instagram });
  assert.deepEqual(after(works, only("failed"), works, only("failed")), good);
});

test("keeps a website that only turns programs down, and what we knew", () => {
  assert.deepEqual(after(works, only("refused"), only("refused")), after(works));
  assert.deepEqual(after(works, only("failed"), only("refused"), only("failed")), after(works));
});

test("keeps everything when there was no time to look", () => {
  assert.deepEqual(after(works, only("unsure")), after(works));
  assert.deepEqual(after(only("gone"), only("unsure")), { instagram });
});

test("forgets a menu that isn't there any more, and websites no longer in Overture", () => {
  assert.equal(after(works, only("works")).menu, undefined);
  assert.deepEqual(Object.keys(learn({ [url]: {} }, [], "2027-01-28", new Set())), []);
});

test("remembers in the bucket, beside the versions", async () => {
  const files = new Map<string, Buffer>();
  const bucket: Bucket = {
    read: async (key) => files.get(key)?.toString(),
    write: async (key, body) => void files.set(key, body),
    list: async () => new Map(),
  };
  assert.deepEqual(await recall(bucket), emptyMemory());
  const memory = learn(emptyMemory(), [works], "2027-01-28", asked);
  await remember(memory, bucket);
  assert.deepEqual([...files.keys()], ["websites.json"]);
  assert.deepEqual(await recall(bucket), memory);
});

test("believes only what a check could have found", () => {
  const lines = [
    "not JSON",
    "null",
    "[]",
    JSON.stringify({ url: "https://nobody-asked.example/", found: "works" }),
    JSON.stringify({ url: "__proto__", found: "works" }),
    JSON.stringify({ url, found: "fine" }),
    JSON.stringify({ url, found: "works", to: "https://elsewhere.example/", menu: "javascript:x" }),
    `{"url":"${url}","fou`,
  ];
  assert.deepEqual(readLooks(file(...lines), asked, today).looks, [{ url, found: "works" }]);
  const twice = file(JSON.stringify(only("failed")), JSON.stringify(works));
  assert.deepEqual(readLooks(twice, asked, today), { day: "2027-01-28", looks: [works] });
});

test("believes only a check that finished, in the last week", () => {
  const line = JSON.stringify(works);
  assert.match(readLooks("", asked, today).wrong!, /didn't start/);
  assert.match(readLooks(`{"day":"2027-01-28"}\n${line}`, asked, today).wrong!, /didn't finish/);
  for (const day of ["2027-01-10", "2027-02-01", "soon"]) {
    const old = file(line).replace("2027-01-28", day);
    assert.match(readLooks(old, asked, today).wrong!, /didn't start/, day);
  }
});

test("counts a check only once, however often it is published", () => {
  const once = learn(emptyMemory(), [only("failed")], "2027-01-28", asked);
  assert.equal(learn(once, [only("failed")], "2027-01-28", asked)[url]!.isDead, undefined);
  assert.equal(learn(once, [only("failed")], "2027-01-20", asked)[url]!.isDead, undefined);
  assert.equal(learn(once, [only("failed")], "2027-02-28", asked)[url]!.isDead, true);
});

test("keeps a menu that couldn't be opened this time", () => {
  assert.equal(after(works, { url, found: "works", isMenuUnsure: true }).menu, menu);
});

test("notices that the check itself went wrong", () => {
  const some = (good: number, bad: number) => [
    ...Array.from({ length: good }, () => works),
    ...Array.from({ length: bad }, () => only("failed")),
  ];
  assert.equal(whatIsWrong(some(70, 30)), undefined);
  assert.match(whatIsWrong(some(40, 60))!, /60% of websites failed/);
  assert.match(whatIsWrong([])!, /found nothing/);
});

test("shows a chain's menu when its website turns us down, but not when the website is dead", () => {
  const website = "https://www.zizzi.co.uk/somewhere";
  const looked = (found: Look["found"], own?: string) =>
    shown(
      { website },
      learn(
        emptyMemory(),
        [{ url: website, found, ...(own && { menu: own }) }],
        today,
        new Set([website]),
      ),
    );
  assert.deepEqual(looked("refused"), { website, menu: "https://www.zizzi.co.uk/menus" });
  assert.deepEqual(looked("works", menu), { website, menu });
  assert.deepEqual(looked("gone"), {});
});

test("shows the menu that a website's owner gave us before the one we found", () => {
  const right = "https://example.com/new-menu";
  const memory = learn(emptyMemory(), [works], today, asked);
  assert.equal(shown({ website: url }, memory, { "example.com": { menu: right } }).menu, right);
});
