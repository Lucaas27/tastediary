import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { gunzipSync } from "node:zlib";
import type { About, Listed } from "../src/clean-list.ts";
import { clean, stages, type Options, type Stage } from "../src/clean.ts";
import { countries } from "../src/countries.ts";
import { openMemory, type Remembered } from "../src/memory.ts";
import type { Found } from "../src/types.ts";
import { found, writeParquet } from "./fixtures.ts";

const top = await mkdtemp(join(tmpdir(), "clean-"));
after(() => rm(top, { recursive: true }));

let folders = 0;
const newFolder = async () => {
  const folder = join(top, String(++folders));
  await mkdir(folder);
  return folder;
};

const country = { ...countries.GB!, fewest: 15 };
const [october, november, december, january] = [
  "2026-10-21.0",
  "2026-11-18.0",
  "2026-12-16.0",
  "2027-01-20.0",
];

/** The IDs of made-up places, in the order of their numbers. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const numbers = (list: { id: string }[]) => list.map((one) => Number(one.id.slice(-12)));

/** Each is about 650 m from the next, in a street, postcode and with a phone number of its own. */
const place = (n: number, name = `Café ${n}`, changes: Partial<Found> = {}): Found =>
  found({
    id: id(n),
    name,
    street: `${n} Example Street`,
    postcode: `M${n} 1AA`,
    longitude: Number((-2.24 + n * 0.01).toFixed(2)),
    latitude: 53.48,
    websites: [],
    phones: [`+44161000${1000 + n}`],
    ...changes,
  });

const bakery = ["food_and_drink", "casual_eatery", "bakery"];
const delivery = ["services_and_business", "food_service", "food_delivery_service"];
const nearly = (n: number) => Number((-2.24 + n * 0.01 + 0.0003).toFixed(4));

const everyone: Found[] = [
  place(1, "Fine Café", { websites: ["https://dead.example/"] }),
  place(2, "Plain Grill"),
  place(3, "Closed Café", { status: "permanently_closed" }),
  place(4, "Resting Café", { status: "temporarily_closed" }),
  // One place, twice. The second knows the website, and the first the street.
  place(5, "Twice Café", { categories: ["food_and_drink", "restaurant", "pizza_restaurant"] }),
  place(6, "The Twice Cafe", {
    ...{ longitude: nearly(5), street: null, postcode: null, phones: ["0161 000 1005"] },
    websites: ["https://twice.example/"],
  }),
  // Perhaps one place.
  place(7, "Maybe Café", { phones: [], confidence: 0.95 }),
  place(8, "Maybe Café", { longitude: nearly(7), street: "Side Road", phones: [] }),
  place(9, "Nina's Test Bakes", { categories: bakery, postcode: "M1 9ZZ" }),
  place(10, "Example ParcelShop", { categories: delivery }),
  // Another business has its door now, and its website is dead.
  place(11, "Old Example Diner", { confidence: 0.7, websites: ["https://gone.example/"] }),
  place(12, "New Example Noodles", {
    ...{ longitude: nearly(11), street: "11 Example Street", postcode: "M11 1AA" },
  }),
  place(13, "Quiet Café", { confidence: 0.55, websites: ["https://gone.example/"] }),
  place(14, "Doubtful Café", { confidence: 0.55, sources: ["meta"] }),
  place(15, "Unseen Café", { websites: ["https://unseen.example/"] }),
  place(16, "Menu Café", { websites: ["http://menu.example/"] }),
  place(17, "Unwanted Café"),
  place(18, "Wrong Name Café"),
  place(19, "Example Holdings Ltd", { categories: ["food_and_drink", "restaurant"] }),
  place(20, "Pictures Café", { socials: ["https://instagram.com/Pictures.Cafe/"] }),
  place(21, "Shaky Café", { websites: ["https://shaky.example/"] }),
  ...[22, 23, 24, 25, 26, 27, 28, 29, 30].map((n) => place(n)),
];

const websites = JSON.stringify({
  "https://dead.example/": { isDead: true, menu: "https://dead.example/menu" },
  "https://twice.example/": { isAbout: ["Twice Café"] },
  "https://gone.example/": { isDead: true },
  "http://menu.example/": { to: "https://menu.example/", menu: "https://menu.example/menu" },
  "https://shaky.example/": { failed: "2026-12-28" },
});

const corrections = JSON.stringify({
  [id(17)]: { answer: "removed", why: "It asked us to" },
  [id(18)]: { name: "Right Name Café", menu: "https://right.example/menu", why: "Renamed" },
});

const registered = (
  n: number,
  name: string,
  isHome = false,
  council = 901,
) => `<EstablishmentDetail>
  <FHRSID>${n}</FHRSID><BusinessName>${name}</BusinessName>
  <BusinessType>Restaurant/Cafe/Canteen</BusinessType><LocalAuthorityCode>${council}</LocalAuthorityCode>
  ${
    isHome
      ? ""
      : `<AddressLine1>${n} Example Street</AddressLine1><PostCode>M${n} 1AA</PostCode>
  <Geocode><Longitude>${-2.24 + n * 0.01}</Longitude><Latitude>53.48</Latitude></Geocode>`
  }
</EstablishmentDetail>`;

const inRegister = [
  registered(1, "Fine Café"),
  registered(9, "Nina's Test Bakes", true),
  registered(11, "New Example Noodles"),
  ...[22, 23, 24, 25, 26, 27, 28].map((n) => registered(n, `Café ${n}`)),
];

/** The agency's site, with a file for each council in the entries. */
const site = (all: string[]) => async (url: string) => {
  const councils = Map.groupBy(all, (entry) => /<LocalAuthorityCode>(\d+)/.exec(entry)![1]!);
  const entries = councils.get(/FHRS(\d+)en/.exec(url)?.[1] ?? "") ?? [];
  return new Response(
    url.endsWith("/open-data")
      ? [...councils.keys()]
          .map((code) => `<a href="/api/open-data-files/FHRS${code}en-GB.xml">Council ${code}</a>`)
          .join("")
      : `<FHRSEstablishment><Header><ItemCount>${entries.length}</ItemCount></Header>
         <EstablishmentCollection>${entries.join("")}</EstablishmentCollection></FHRSEstablishment>`,
  );
};

const register = (entries = inRegister) => ({
  get: site(entries),
  wait: async () => {},
  fewest: 1,
});

let parquets = 0;
async function overture(places: Found[]) {
  const path = join(top, `${++parquets}.parquet`);
  await writeParquet(path, places);
  return path;
}
const all = await overture(everyone);

/** Runs the command in a folder, by default the first run for all the places. It returns what it said. */
async function run(out: string, changes: Partial<Options> = {}) {
  const lines: string[] = [];
  const { log = () => {}, ...others } = changes;
  await clean({
    ...{ country, release: december!, out, isFirst: true, websites, corrections, source: all },
    ...{ register: register(), now: new Date("2026-12-26T12:00:00Z"), commit: "abc1234" },
    log: (line) => {
      lines.push(line);
      log(line);
    },
    ...others,
  });
  return lines;
}

const listFile = (out: string) => join(out, "GB", "list.ndjson.gz");
const listIn = async (out: string, file = listFile(out)) =>
  gunzipSync(await readFile(file))
    .toString()
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Listed);

const listed = async (out: string, n: number) =>
  (await listIn(out)).find((one) => one.id === id(n));

/** What the memory has of a country, and its fingerprint. */
function memoryIn(out: string) {
  const memory = openMemory(join(out, "memory.db"));
  const places = memory.all("GB");
  const state = memory.fingerprint("GB");
  memory.close();
  return { state, places, of: (n: number): Remembered | undefined => places.get(id(n)) };
}

/** Everything that a run leaves behind for the next one or for the publisher. */
const leftIn = async (out: string) => ({
  list: await listIn(out),
  about: await readFile(join(out, "GB", "about.json"), "utf8"),
  memory: memoryIn(out).state,
});

/** Runs it, and then again with all the work done anew, which must change nothing. */
async function twice(out: string, changes: Partial<Options>) {
  const lines = await run(out, changes);
  const once = await leftIn(out);
  await run(out, { ...changes, againFrom: "collect" });
  assert.deepEqual(await leftIn(out), once);
  return lines;
}

const line = (n: number, name: string, answer: string, changes: object = {}) => ({
  id: id(n),
  name,
  kind: "Coffee",
  address: `${n} Example Street, Manchester`,
  longitude: Number((-2.24 + n * 0.01).toFixed(2)),
  latitude: 53.48,
  answer: answer === "fine" || answer === "good-evidence" ? "shown" : "search",
  reason: answer,
  sure: answer === "good-evidence" ? 0.9 : answer === "fine" ? 0.9 : 0.4,
  ...changes,
});

const whole = [
  line(1, "Fine Café", "good-evidence"),
  line(2, "Plain Grill", "fine"),
  line(4, "Resting Café", "closed-for-now"),
  line(5, "Twice Café", "good-evidence", {
    ...{ kind: "Restaurant", food: "pizza", website: "https://twice.example/" },
    replaces: [{ id: id(6), longitude: nearly(5), latitude: 53.48 }],
  }),
  line(7, "Maybe Café", "fine", { sure: 0.95 }),
  line(8, "Maybe Café", "maybe-double", {
    ...{ address: "Side Road, Manchester", longitude: nearly(7) },
  }),
  line(11, "Old Example Diner", "replaced-at-door"),
  line(12, "New Example Noodles", "good-evidence", {
    ...{ address: "11 Example Street, Manchester", longitude: nearly(11) },
  }),
  line(13, "Quiet Café", "maybe-closed"),
  line(14, "Doubtful Café", "one-weak-source"),
  line(15, "Unseen Café", "fine"),
  line(16, "Menu Café", "fine", {
    ...{ website: "https://menu.example/", menu: "https://menu.example/menu" },
  }),
  line(18, "Right Name Café", "fine", { menu: "https://right.example/menu" }),
  line(19, "Example Holdings Ltd", "maybe-not-food", { kind: "Restaurant" }),
  line(20, "Pictures Café", "fine", { instagram: "https://www.instagram.com/pictures.cafe" }),
  line(21, "Shaky Café", "fine", { website: "https://shaky.example/" }),
  ...[22, 23, 24, 25, 26, 27, 28].map((n) => line(n, `Café ${n}`, "good-evidence")),
  ...[29, 30].map((n) => line(n, `Café ${n}`, "fine")),
];

const first = await newFolder();
const firstLines = await run(first);

test("makes the whole list", async () => {
  assert.deepEqual(await listIn(first), whole);
});

test("says beside the list what was decided", async () => {
  const about = JSON.parse(await readFile(join(first, "GB", "about.json"), "utf8")) as About;
  const { reasons, ...rest } = about;
  assert.deepEqual(rest, {
    ...{ format: 1, country: "GB", release: december, made: "2026-12-26T12:00:00.000Z" },
    ...{ commit: "abc1234", places: 25, joined: 1 },
    answers: { shown: 19, search: 6, removed: 5 },
  });
  assert.deepEqual(Object.fromEntries(Object.entries(reasons).filter(([, many]) => many > 0)), {
    ...{ fine: 9, "good-evidence": 10, "overture-closed": 1, "replaced-at-door": 1 },
    ...{ "closed-for-now": 1, "maybe-closed": 1, "one-weak-source": 1, "not-food": 1 },
    ...{ "maybe-not-food": 1, "maybe-home": 1, double: 1, "maybe-double": 1, "by-hand": 1 },
  });
});

test("removed places are in the memory with their reason, never in the list", async () => {
  const memory = memoryIn(first);
  const removed = [...memory.places.values()].filter(({ answer }) => answer === "removed");
  assert.deepEqual(
    removed.map(({ id: one, reason }) => [Number(one.slice(-12)), reason]),
    [
      [3, "overture-closed"],
      [6, "double"],
      [9, "maybe-home"],
      [10, "not-food"],
    ],
  );
  const inList = new Set((await listIn(first)).map((one) => one.id));
  assert.ok(removed.every((one) => !inList.has(one.id)));
  assert.equal(memory.places.size, everyone.length);
});

test("the memory keeps what the rules said, and not a correction", () => {
  const { of } = memoryIn(first);
  assert.deepEqual([of(17)?.answer, of(17)?.reason], ["shown", "fine"]);
  assert.equal(of(18)?.place.name, "Wrong Name Café");
});

test("every stage says what it did in one line", () => {
  for (const name of stages) {
    assert.equal(firstLines.filter((said) => said.startsWith(`${name}: `)).length, 1, name);
  }
  assert.match(firstLines.join("\n"), /1 with a website that nobody opened/);
});

for (const name of stages) {
  test(`a run stopped after ${name} goes on to the same list`, async () => {
    const out = await newFolder();
    const stop = (said: string) => {
      if (said.startsWith(`${name}: `)) throw new Error("Stopped");
    };
    await assert.rejects(run(out, { log: stop }), /^Error: Stopped$/);
    assert.equal(memoryIn(out).places.size, 0);
    const lines = await run(out);
    assert.ok(
      lines.some((said) => said.startsWith(`${name}: `) && said.endsWith("(saved before)")),
    );
    assert.deepEqual(await listIn(out), whole);
    assert.equal(memoryIn(out).state, memoryIn(first).state);
  });
}

test("running a finished month again changes nothing", async () => {
  const out = await newFolder();
  await twice(out, {});
  assert.deepEqual(await listIn(out), whole);
  // Nothing has to be done again then, also for a stage alone.
  assert.ok((await run(out))[1]!.endsWith("(saved before)"));
  assert.ok((await run(out, { only: "join" }))[1]!.endsWith("(saved before)"));
});

test("a correction of an entry that was joined goes to the place that replaced it", async () => {
  const out = await newFolder();
  const why = "It asked us to";
  const removing = JSON.stringify({ [id(6)]: { answer: "removed", why } });
  const lines = await run(out, { corrections: removing });
  assert.equal(await listed(out, 5), undefined);
  assert.ok(!lines.some((said) => said.startsWith("corrections: ")));
  // The memory keeps what the rules said.
  assert.equal(memoryIn(out).of(5)?.answer, "shown");

  // Also when Overture no longer has the entry. It is no surprise, so nobody has to accept it.
  const source = await overture(without(6));
  await run(out, { isFirst: false, corrections: removing, release: january, source });
  assert.equal(await listed(out, 5), undefined);

  const renaming = JSON.stringify({
    [id(5)]: { name: "Own Name", why },
    [id(6)]: { name: "Other Name", menu: "https://twice.example/menu", why },
  });
  await run(out, { ...next, corrections: renaming, release: january, source });
  const { name, menu, answer } = (await listed(out, 5))!;
  assert.deepEqual([name, menu, answer], ["Own Name", "https://twice.example/menu", "shown"]);

  // What it says of itself goes first.
  const both = JSON.stringify({
    [id(5)]: { answer: "shown", why },
    [id(6)]: { answer: "removed", why },
  });
  await run(out, { ...next, corrections: both, release: january, source });
  assert.equal((await listed(out, 5))?.answer, "shown");
});

test("says which correction fits no place", async () => {
  const wrong = JSON.stringify({ [id(99)]: { answer: "removed", why: "A slip of the pen" } });
  const lines = await run(await newFolder(), { corrections: wrong });
  assert.equal(lines.filter((said) => said.includes(id(99))).length, 1);
});

test("a stage can be done again, with those after it", async () => {
  const out = await newFolder();
  const stop = (said: string) => {
    if (said.startsWith("decide: ")) throw new Error("Stopped");
  };
  await assert.rejects(run(out, { log: stop }));
  const lines = await run(out, { againFrom: "join" });
  const saved = (name: Stage) =>
    lines.find((said) => said.startsWith(`${name}: `))?.endsWith("(saved before)");
  assert.deepEqual(stages.map(saved), [undefined, undefined, true, false, false, false]);
  assert.deepEqual(await listIn(out), whole);
});

test("the stages one by one make the same list", async () => {
  const out = await newFolder();
  for (const only of stages) {
    assert.equal(existsSync(listFile(out)), false);
    assert.equal(memoryIn(out).places.size, 0);
    const lines = await run(out, { only });
    // It reads only the one before it, and does nothing of that again.
    const did = lines.filter((said) => stages.some((name) => said.startsWith(`${name}: `)));
    const [before] = stages.slice(stages.indexOf(only) - 1);
    assert.deepEqual(
      did.map((said) => [said.split(":")[0], said.endsWith("(saved before)")]),
      [...(only === "collect" ? [] : [[before, true]]), [only, false]],
    );
  }
  assert.deepEqual(await listIn(out), whole);
  assert.equal(memoryIn(out).state, memoryIn(first).state);
});

test("a stage alone needs the saved result of the one before it", async () => {
  const out = await newFolder();
  await assert.rejects(
    run(out, { only: "tidy" }),
    /^Error: tidy can't start: collect has no saved/,
  );
  await run(out, { only: "collect" });
  await assert.rejects(
    run(out, { only: "join" }),
    /^Error: join can't start: evidence has no saved/,
  );
  // Made with other corrections, so it doesn't count.
  const other = { only: "tidy", corrections: "{}" } as const;
  await assert.rejects(run(out, other), /collect has no saved result/);
  await run(out, { only: "tidy" });
  // Again changes nothing.
  assert.match((await run(out, { only: "tidy" })).join("\n"), /^tidy: .*\(saved before\)$/m);
});

test("the command refuses a stage it doesn't know, and --only with --again-from", async () => {
  const command = join(import.meta.dirname, "../src/clean.ts");
  for (const wrong of [
    ["--only", "wash"],
    ["--only", ""],
    ["--again-from", "wash"],
    ["--only", "join", "--again-from", "join"],
  ]) {
    // Each stops before it reads or writes anything.
    const [code, said] = await new Promise<[unknown, string]>((done) =>
      execFile(process.execPath, [command, "GB", ...wrong], (error, _, stderr) =>
        done([error?.code, stderr]),
      ),
    );
    assert.equal(code, 1);
    assert.match(said, /^usage: /);
  }
});

test("a later stage alone never asks for the register", async () => {
  const out = await newFolder();
  // One council can't be read at first. If it came in between two stages, they wouldn't fit together.
  const two = [...inRegister, registered(29, "Café 29", false, 902)];
  const get = site(two);
  const broken = async (url: string) =>
    url.includes("FHRS902") ? Promise.reject(new Error("no answer")) : get(url);
  await run(out, { only: "collect", register: { ...register(), get: broken } });
  let asked = 0;
  const counting = (url: string) => (asked++, get(url));
  await run(out, { only: "tidy", register: { ...register(), get: counting } });
  assert.equal(asked, 0);
});

test("the answers stand beside their saved result", async () => {
  const about = JSON.parse(await readFile(join(first, "GB", "about.json"), "utf8")) as About;
  const decide = JSON.parse(await readFile(join(first, "GB", "decide.json"), "utf8")) as {
    counts: Record<string, number>;
  };
  assert.deepEqual(decide.counts, { ...about.answers, ...about.reasons });
});

test("another correction starts again from the beginning", async () => {
  const out = await newFolder();
  const stop = (said: string) => {
    if (said.startsWith("decide: ")) throw new Error("Stopped");
  };
  await assert.rejects(run(out, { log: stop }));
  const lines = await run(out, { corrections: "{}" });
  assert.ok(!lines.some((said) => said.endsWith("(saved before)")));
  assert.equal((await listed(out, 17))?.reason, "fine");
});

/** The next runs, after the first one, each with what changes in Overture. A small country changes a lot. */
const next = { isFirst: false, accept: true };
const without = (...left: number[]) => everyone.filter((one) => !left.includes(numbers([one])[0]!));

test("a place that Overture left out goes on from the memory", async () => {
  const out = await newFolder();
  await twice(out, { release: october });

  // Left out once: it stays as it was.
  const once = await overture(without(1, 2, 30));
  await twice(out, { ...next, release: november, source: once });
  assert.deepEqual(await listIn(out), whole);
  const { missing, firstRelease, lastRelease } = memoryIn(out).of(2)!;
  assert.deepEqual([missing, firstRelease, lastRelease], [1, october, october]);

  // Left out twice: a new entry of the same place replaces it. Without one it is only in the search.
  const again = place(31, "Plain Grill", { ...everyone[1], id: id(31) });
  const gone = await overture([...without(1, 2, 30), again]);
  await twice(out, { ...next, release: december, source: gone });
  const replacing = await listed(out, 31);
  assert.deepEqual(replacing?.replaces, [{ id: id(2), longitude: -2.22, latitude: 53.48 }]);
  assert.equal(await listed(out, 2), undefined);
  const { answer, reason, sure } = (await listed(out, 30))!;
  assert.deepEqual([answer, reason, sure], ["search", "gone-from-overture", 0.4]);
  assert.equal(memoryIn(out).of(2)?.reason, "double");

  // A month later, what it replaced is still known, and one that came back is as before.
  await twice(out, {
    ...next,
    release: january,
    source: await overture([...without(1, 2), again]),
  });
  assert.deepEqual(numbers((await listed(out, 31))?.replaces ?? []), [2]);
  assert.equal((await listed(out, 30))?.reason, "fine");
  assert.equal(memoryIn(out).of(30)?.missing, 0);
});

test("a release without the place doesn't confirm an answer that waits", async () => {
  const out = await newFolder();
  const low = await overture([...without(2), place(2, "Plain Grill", { confidence: 0.3 })]);
  await twice(out, { release: october });
  await twice(out, { ...next, release: november, source: low });
  const waiting = { answer: "search", reason: "low-score", release: november };
  assert.deepEqual(memoryIn(out).of(2)?.waiting, waiting);
  await twice(out, { ...next, release: december, source: await overture(without(2)) });
  assert.equal((await listed(out, 2))?.answer, "shown");
  assert.deepEqual(memoryIn(out).of(2)?.waiting, waiting);
  await twice(out, { ...next, release: january, source: low });
  assert.equal((await listed(out, 2))?.reason, "low-score");
});

test("a place that the register lost in two releases is removed", async () => {
  const out = await newFolder();
  const lost = register(inRegister.filter((entry) => !entry.includes("Café 22")));
  await twice(out, { release: october, now: new Date("2026-10-26") });
  await twice(out, { ...next, release: november, now: new Date("2026-11-26"), register: lost });
  assert.equal((await listed(out, 22))?.reason, "good-evidence");
  assert.equal(memoryIn(out).of(22)?.wasInRegister, true);
  await twice(out, { ...next, release: december, now: new Date("2026-12-26"), register: lost });
  assert.equal(await listed(out, 22), undefined);
  assert.equal(memoryIn(out).of(22)?.reason, "left-register");
});

const down = { ...register(), get: () => Promise.reject(new Error("no answer")) };

test("two months without the register change nothing", async () => {
  const out = await newFolder();
  const cakes = ["shopping", "food_and_beverage_store", "patisserie_cake_shop"];
  const source = await overture([
    ...everyone,
    // Only the register speaks for these.
    place(41, "Test Cakes", { categories: cakes }),
    place(42, "Test Parcels", { categories: delivery }),
    place(43, "Faint Café", { confidence: 0.55, websites: ["https://gone.example/"] }),
    // These the register should have, and doesn't.
    place(44, "Test Loaves", { categories: bakery }),
    place(45, "Test Rolls", { sources: ["Foursquare"], confidence: 0.77 }),
    // Another name for one that it has.
    place(46, "Other Name", { ...{ longitude: nearly(22) }, phones: ["+441610001022"] }),
    // Only its name matches a home, and the register calls that a restaurant.
    place(47, "Quuxo Tapas", { postcode: "M1 8ZZ" }),
  ]);
  const names = { 41: "Test Cakes", 42: "Test Parcels", 43: "Faint Café" };
  const more = Object.entries(names).map(([n, name]) => registered(Number(n), name));
  const entries = [...inRegister, ...more, registered(47, "Quuxo Tapas", true)];
  await twice(out, {
    release: october,
    now: new Date("2026-10-26"),
    register: register(entries),
    source,
  });
  const list = await listIn(out);
  const reasons = [41, 42, 43, 44, 45, 46, 47].map(
    (n) => list.find((one) => one.id === id(n))?.reason,
  );
  assert.deepEqual(reasons, [
    ...["good-evidence", "good-evidence", "good-evidence"],
    ...["maybe-home", "one-weak-source", "maybe-double", "maybe-home"],
  ]);
  for (const [release, day] of [
    [november, "2026-11-26"],
    [december, "2026-12-26"],
  ] as const) {
    const now = new Date(day);
    const lines = await twice(out, { ...next, release, now, register: down, source });
    assert.match(lines[0]!, /Going on without it/);
    assert.deepEqual(await listIn(out), list);
  }
});

test("without the register, other news still counts", async () => {
  const out = await newFolder();
  const cakes = ["shopping", "food_and_beverage_store", "patisserie_cake_shop"];
  const source = (status: Found["status"]) =>
    overture([...everyone, place(41, "Test Cakes", { categories: cakes, status })]);
  const entries = register([...inRegister, registered(41, "Test Cakes")]);
  await twice(out, { release: october, register: entries, source: await source("open") });
  const resting = await source("temporarily_closed");
  for (const [release, day] of [
    [november, "2027-01-26"],
    [december, "2027-02-26"],
  ] as const) {
    const lines = await twice(out, {
      ...{ ...next, release, now: new Date(day), register: down, source: resting },
    });
    assert.match(lines[0]!, /Going on without it/);
  }
  assert.equal((await listed(out, 41))?.reason, "closed-for-now");
});

test("a month without the register doesn't confirm that it lost a place, nor take it back", async () => {
  const out = await newFolder();
  const february = "2027-02-17.0";
  const lost = register(inRegister.filter((entry) => !entry.includes("Café 22")));
  const month = (release: string, day: string, from: Options["register"]) =>
    twice(out, { ...next, release, now: new Date(day), register: from });
  await twice(out, { release: october, now: new Date("2026-10-26") });
  await month(november, "2026-11-26", lost);
  await month(december, "2026-12-26", down);
  assert.equal((await listed(out, 22))?.reason, "good-evidence");
  assert.equal(memoryIn(out).of(22)?.waiting?.release, november);
  await month(january, "2027-01-26", lost);
  assert.equal(memoryIn(out).of(22)?.reason, "left-register");
  await month(february, "2027-02-26", down);
  assert.equal(memoryIn(out).of(22)?.reason, "left-register");
  assert.equal(await listed(out, 22), undefined);
});

test("two months in which one council fails change nothing", async () => {
  const out = await newFolder();
  const two = [
    ...inRegister,
    registered(29, "Café 29", false, 902),
    // Matched to a home by its name, and the register calls it a restaurant.
    registered(30, "Café 30", true),
  ];
  const source = await overture([...without(30), place(30, "Café 30", { postcode: "M1 8ZZ" })]);
  await twice(out, {
    release: october,
    now: new Date("2026-10-26"),
    register: register(two),
    source,
  });
  const list = await listIn(out);
  assert.equal((await listed(out, 30))?.reason, "maybe-home");
  assert.equal((await listed(out, 29))?.reason, "good-evidence");
  const get = async (url: string) =>
    url.includes("FHRS902") ? Promise.reject(new Error("no answer")) : site(two)(url);
  for (const [release, day] of [
    [november, "2026-11-26"],
    [december, "2026-12-26"],
  ] as const) {
    const failing = { ...register(), get };
    const now = new Date(day);
    const lines = await twice(out, { ...next, release, now, register: failing, source });
    assert.ok(lines.includes("register: Council 902 can't be read: no answer"));
    assert.deepEqual(await listIn(out), list);
  }
});

test("another way to write its address doesn't take a place out of the register", async () => {
  const out = await newFolder();
  const entries = [...inRegister, registered(48, "Exampel's Pizza")];
  const source = async (street: string) =>
    overture([...everyone, place(48, "Exampels", { street })]);
  const before = await source("48 Example Street");
  await twice(out, {
    release: october,
    now: new Date("2026-10-26"),
    register: register(entries),
    source: before,
  });
  assert.equal((await listed(out, 48))?.reason, "good-evidence");
  assert.equal(memoryIn(out).of(48)?.registerId, "48");
  const moved = await source("Example House");
  for (const [release, day] of [
    [november, "2026-11-26"],
    [december, "2026-12-26"],
  ] as const) {
    const changes = { release, now: new Date(day), register: register(entries), source: moved };
    await twice(out, { ...next, ...changes });
    assert.equal((await listed(out, 48))?.reason, "good-evidence");
  }
});

test("a place goes when the register gives its entry to the next business", async () => {
  const out = await newFolder();
  const entry = (name: string) => register([...inRegister, registered(48, name)]);
  const old = place(48, "Quuxo Grill", { confidence: 0.7, websites: ["https://gone.example/"] });
  const before = await overture([...everyone, old]);
  await twice(out, {
    ...{ release: october, now: new Date("2026-10-26"), source: before },
    register: entry("Quuxo Grill"),
  });
  const source = await overture([
    ...[...everyone, old],
    place(49, "Corge Noodles", {
      street: "48 Example Street",
      postcode: "M48 1AA",
      longitude: -1.76,
    }),
  ]);
  const month = (release: string, day: string) =>
    twice(out, { ...next, release, now: new Date(day), register: entry("Corge Noodles"), source });
  await month(november, "2026-11-26");
  assert.equal((await listed(out, 48))?.reason, "good-evidence");
  await month(december, "2026-12-26");
  assert.equal(await listed(out, 48), undefined);
  assert.equal(memoryIn(out).of(48)?.reason, "left-register");
  assert.equal((await listed(out, 49))?.reason, "good-evidence");
});

test("a new entry never takes over the register's ID of what is a home now", async () => {
  const out = await newFolder();
  await twice(out, { release: october, now: new Date("2026-10-26") });
  assert.equal(memoryIn(out).of(22)?.registerId, "22");
  await twice(out, {
    ...{ ...next, release: november, now: new Date("2026-11-26") },
    source: await overture(without(22)),
  });
  // Two homes with the name, so only the ID says that it is one.
  const others = inRegister.filter((entry) => !entry.includes("Café 22"));
  const homes = [registered(22, "Café 22", true), registered(99, "Café 22", true)];
  await twice(out, {
    ...{ ...next, release: december, now: new Date("2026-12-26") },
    register: register([...others, ...homes]),
    source: await overture([...without(22), { ...place(22), id: id(32) }]),
  });
  const { wasHome, registerId, registerSaid } = memoryIn(out).of(32)!;
  assert.deepEqual([wasHome, registerId, registerSaid], [true, undefined, undefined]);
});

test("a removed place that Overture left out is forgotten in the end, unless we want it", async () => {
  const out = await newFolder();
  await run(out, { release: "2025-01-15.0" });
  const source = await overture(without(3, 10, 22));
  const wanted = JSON.stringify({ [id(10)]: { answer: "shown", why: "A real shop" } });
  for (let month = 1; month <= 13; month++) {
    const release = `2026-${String(month).padStart(2, "0")}-15.0`;
    const lines = await run(out, { ...next, release, source, corrections: wanted });
    // The one that we want, and one that is still in the register.
    const isSaid = lines.some((said) => said.includes("2 left out by Overture six times or more"));
    assert.equal(isSaid, month >= 6);
    assert.equal(memoryIn(out).of(3)?.missing, month > 12 ? undefined : month);
    assert.equal((await listed(out, 10))?.reason, "by-hand");
  }
});

test("a place left out once keeps its own score, whatever we would say of it now", async () => {
  const out = await newFolder();
  const sure = await overture([...without(22), place(22, "Café 22", { confidence: 0.97 })]);
  const lost = register(inRegister.filter((entry) => !entry.includes("Café 22")));
  await run(out, { release: october, now: new Date("2026-10-26"), source: sure });
  const source = await overture(without(22));
  await run(out, { ...next, release: november, register: lost, source });
  const { reason, sure: score } = (await listed(out, 22))!;
  assert.deepEqual([reason, score], ["good-evidence", 0.97]);
});

test("a new entry takes over what we knew of the place that it replaces", async () => {
  const out = await newFolder();
  const lost = register(inRegister.filter((entry) => !entry.includes("Café 22")));
  await twice(out, { release: october, now: new Date("2026-10-26") });
  const source = await overture(without(22));
  await twice(out, { ...next, release: november, register: lost, source });
  const again = await overture([...without(22), { ...place(22), id: id(32) }]);
  await twice(out, { ...next, release: december, register: lost, source: again });
  assert.deepEqual(numbers((await listed(out, 32))?.replaces ?? []), [22]);
  const { wasInRegister, council, firstRelease, lastRelease } = memoryIn(out).of(32)!;
  assert.deepEqual(
    [wasInRegister, council, firstRelease, lastRelease],
    [true, "901", october, december],
  );
});

test("a new entry that came in the month when the old one went takes over too", async () => {
  const out = await newFolder();
  const february = "2027-02-17.0";
  const lost = register(inRegister.filter((entry) => !entry.includes("Café 22")));
  await twice(out, { release: october, now: new Date("2026-10-26") });
  const source = await overture([...without(22), { ...place(22), id: id(32) }]);
  const month = (release: string, day: string) =>
    twice(out, { ...next, release, now: new Date(day), register: lost, source });

  // Left out once, the old one stays, and the new one is only its double.
  await month(november, "2026-11-26");
  assert.deepEqual(numbers((await listed(out, 22))?.replaces ?? []), [32]);

  // Left out twice, the new one wins, and goes on with what we knew of the old one.
  await month(december, "2026-12-26");
  assert.deepEqual(numbers((await listed(out, 32))?.replaces ?? []), [22]);
  const { wasInRegister, council, firstRelease } = memoryIn(out).of(32)!;
  assert.deepEqual([wasInRegister, council, firstRelease], [true, "901", october]);

  await month(january, "2027-01-26");
  assert.equal((await listed(out, 32))?.answer, "shown");
  assert.equal(memoryIn(out).of(32)?.waiting?.reason, "left-register");
  await month(february, "2027-02-26");
  assert.equal(await listed(out, 32), undefined);
  assert.equal(memoryIn(out).of(32)?.reason, "left-register");
});

test("a new entry keeps the website that it took from the place it replaces", async () => {
  const out = await newFolder();
  await twice(out, { release: october });
  await twice(out, { ...next, release: november, source: await overture(without(16)) });
  const source = await overture([...without(16), { ...everyone[15]!, id: id(36), websites: [] }]);
  await twice(out, { ...next, release: december, source });
  const { website, menu, replaces } = (await listed(out, 36))!;
  assert.deepEqual([website, menu], ["https://menu.example/", "https://menu.example/menu"]);
  assert.deepEqual(numbers(replaces!), [16]);
});

test("a place removed by hand is no surprise either when a third entry replaces it", async () => {
  const out = await newFolder();
  const removing = JSON.stringify({ [id(6)]: { answer: "removed", why: "It asked us to" } });
  await run(out, { release: october, corrections: removing });
  const later = { ...next, corrections: removing };
  await run(out, { ...later, release: november, source: await overture(without(5, 6)) });
  const source = await overture([...without(5, 6), { ...everyone[4]!, id: id(35) }]);
  // Nobody has to accept it.
  await run(out, { ...later, accept: false, release: december, source });
  assert.equal(await listed(out, 35), undefined);
  assert.deepEqual(numbers(memoryIn(out).of(35)!.replaces), [5, 6]);
});

test("a council that is no longer listed doesn't hide homes, and none of its places is lost", async () => {
  const out = await newFolder();
  const two = [...inRegister, registered(29, "Café 29", false, 902)];
  await twice(out, { release: october, now: new Date("2026-10-26"), register: register(two) });
  assert.equal(memoryIn(out).of(29)?.council, "902");
  const home = place(33, "Ann's Test Bakes", { categories: bakery, postcode: "M1 8ZZ" });
  const later = [registered(33, "Ann's Test Bakes", true), ...inRegister];
  const source = await overture([...everyone, home]);
  for (const [release, day] of [
    [november, "2026-11-26"],
    [december, "2026-12-26"],
    [january, "2027-01-26"],
  ] as const) {
    const lines = await twice(out, {
      ...{ ...next, release, now: new Date(day), source },
      register: register(later),
    });
    assert.ok(lines.includes("register: council 902 is no longer listed"));
    assert.equal(memoryIn(out).of(33)?.wasHome, true);
    assert.equal((await listed(out, 29))?.answer, "shown");
  }
});

test("refuses to start with the wrong memory", async () => {
  const out = await newFolder();
  await assert.rejects(run(out, { isFirst: false }), /knows nothing yet.*--first/);
  await run(out, { release: november });
  // The first one again: still nothing came before it.
  await assert.rejects(run(out, { isFirst: false, release: november }), /knows nothing yet/);
  await run(out, { release: november });
  await assert.rejects(run(out, { release: december }), /already knows.*without --first/);
  await assert.rejects(run(out, { ...next, release: october }), /older than 2026-11-18\.0/);
  await run(out, { ...next, release: december });
  await assert.rejects(run(out, { release: december }), /already knows/);
});

test("lets go of the folder when the memory can't be opened", async () => {
  const out = await newFolder();
  await mkdir(join(out, "memory.db"));
  await assert.rejects(run(out), /unable to open database file/);
  await rm(join(out, "memory.db"), { recursive: true });
  await run(out);
});

test("keeps the register of this month and the last one", async () => {
  const out = await newFolder();
  for (const name of ["2025-12", "2026-10", "2026-11", "2026-1", "notes"]) {
    await mkdir(join(out, "register", name), { recursive: true });
  }
  const stop = (said: string) => {
    if (said.startsWith("hand_over: ")) throw new Error("Stopped");
  };
  await assert.rejects(run(out, { log: stop }));
  assert.ok(existsSync(join(out, "register", "2026-10")));
  await run(out);
  const kept = (await readdir(join(out, "register"))).toSorted();
  assert.deepEqual(kept, ["2026-1", "2026-11", "2026-12", "notes"]);
});

test("goes on without the register when it can't be read", async () => {
  const out = await newFolder();
  const lines = await run(out, { register: down });
  assert.match(lines[0]!, /can't be read: no answer\. Going on without it\.$/);
  assert.equal((await listed(out, 1))?.reason, "fine");
  assert.equal((await listed(out, 11))?.reason, "fine");
});

test("the memory is saved last", async () => {
  const out = await newFolder();
  // Something in the place of the list, so that it can't be put there.
  await mkdir(listFile(out), { recursive: true });
  await assert.rejects(run(out));
  assert.equal(memoryIn(out).places.size, 0);
  await rm(listFile(out), { recursive: true });
  await run(out);
  assert.deepEqual(await listIn(out), whole);
});

test("a list with a problem is never handed over", async () => {
  const out = await newFolder();
  await run(out, { release: november });
  const { state } = memoryIn(out);
  const few = { isFirst: false, source: await overture(everyone.slice(0, 5)) };
  const strict = { ...country, fewest: 1000 };
  await assert.rejects(run(out, { ...few, country: strict, accept: true }), {
    message: "Nothing was handed over:\n- Only 25 places. Expected at least 1000.",
  });
  assert.deepEqual(await listIn(out), whole);
  assert.equal(memoryIn(out).state, state);
  assert.equal((await listIn(out, join(out, "GB", "list.refused.ndjson.gz"))).length, 25);
});

test("--rules today gives what place-data lets through", async () => {
  const out = await newFolder();
  const more = [
    // The same name at the same spot as another, so place-data drops it.
    place(41, "Plain Grill", { categories: delivery, longitude: -2.22 }),
    place(42, "Test Tandoori", { categories: delivery }),
    place(43, "Too Doubtful", { confidence: 0.4 }),
  ];
  const source = await overture([...everyone, ...more]);
  await run(out, { rules: "today", isFirst: false, source });
  const list = await listIn(out, join(out, "GB", "today", "list.ndjson.gz"));
  const gone = [3, 10, 41, 43];
  const expected = [...everyone, ...more].filter((one) => !gone.includes(numbers([one])[0]!));
  assert.deepEqual(numbers(list), numbers(expected));
  assert.ok(
    list.every(
      ({ answer, reason, replaces }) => `${answer} ${reason}` === "shown fine" && !replaces,
    ),
  );
  assert.equal(list.find((one) => one.id === id(13))?.sure, 0.55);
  assert.equal(list.find((one) => one.id === id(13))?.website, undefined);
  assert.equal(existsSync(join(out, "memory.db")), false);
  assert.equal(existsSync(listFile(out)), false);
});

test("today's rules can run beside the others", async () => {
  const out = await newFolder();
  await Promise.all([run(out), run(out, { rules: "today" })]);
  assert.deepEqual(await listIn(out), whole);
  for (const folder of ["GB", "GB/today"]) {
    assert.equal(existsSync(join(out, folder, "duckdb")), false);
  }
});

test("two runs never share a country's folder", async () => {
  const out = await newFolder();
  const results = await Promise.allSettled([run(out), run(out)]);
  const failed = results.filter((result) => result.status === "rejected");
  assert.equal(failed.length, 1);
  assert.match(String(failed[0]!.reason), /Another run is busy in /);
  assert.deepEqual(await listIn(out), whole);
});
