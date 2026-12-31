import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { foods, type Food, type PlaceRow } from "../../app/src/squares.ts";
import type { Bucket } from "../src/bucket.ts";
import { build } from "../src/build.ts";
import type { CleanPlace } from "../src/clean-list.ts";
import type { PublishedCountry } from "../src/countries.ts";
import { folderInbox, openList, type Inbox } from "../src/inbox.ts";
import { kinds } from "../src/place.ts";
import { publishLists, wrongOptions, type Wanted } from "../src/publish-lists.ts";
import { currentVersion, release } from "../src/release.ts";
import { clean, fakeBucket, listFile, place } from "./fixtures.ts";

// Two made-up countries in the sea, each with one town.
const country = (code: string, longitude: number): PublishedCountry => ({
  code,
  name: `Example ${code}`,
  box: { west: longitude - 1, east: longitude + 1, south: -41, north: -39 },
  towns: { Exampleton: { longitude, latitude: -40 } },
  fewest: 100,
  expected: "about 200",
  hasRegister: code === "AA",
});
const [aa, bb] = [country("AA", -120), country("BB", -110)];
const allFoods = Object.keys(foods) as Food[];
const links = {
  website: "https://cafe.example/",
  menu: "https://cafe.example/menu",
  instagram: "https://www.instagram.com/cafe",
};

/** Every kind and food, all in the town. */
const placesOf = ({ towns }: PublishedCountry): CleanPlace[] =>
  Array.from({ length: 200 }, (_, index) =>
    clean({
      ...towns.Exampleton!,
      ...links,
      kind: kinds[index % kinds.length]!,
      food: allFoods[index % allFoods.length]!,
    }),
  );
const [inAa, inBb] = [placesOf(aa), placesOf(bb)];

const december = "2026-12-28T04:00:00.000Z";
const january = "2027-01-28T04:00:00.000Z";
const soonAfter = (made: string) => new Date(Date.parse(made) + 60 * 60 * 1000);
const [firstVersion, secondVersion] = ["2026-12-28-0500", "2027-01-28-0500"];

const offered = (code: string, places: CleanPlace[], made: string, changes: object = {}) => {
  const { text, about } = listFile(places, { country: code, made, ...changes });
  return { list: gzipSync(text), about };
};
type Offer = ReturnType<typeof offered>;
const inboxOf = (offers: Record<string, Offer | undefined>): Inbox => ({
  read: async (code) => offers[code],
});

const strict = { drop: false, changes: false };
const accepted = { drop: true, changes: false };

function wantedOf(changes: Partial<Wanted>): Wanted & { lines: string[] } {
  const lines: string[] = [];
  return {
    countries: [aa, bb],
    corrections: "{}",
    wellKnown: { AA: [inAa[0]!.id], BB: [inBb[0]!.id] },
    sameLists: false,
    again: false,
    accept: strict,
    now: soonAfter(january),
    log: (line) => lines.push(line),
    lines,
    ...changes,
  };
}

/** A bucket whose phones have the first version of both countries. */
async function afterDecember() {
  const fake = fakeBucket();
  const result = await publishLists(
    wantedOf({
      bucket: fake.bucket,
      inbox: inboxOf({ AA: offered("AA", inAa, december), BB: offered("BB", inBb, december) }),
      accept: accepted,
      now: soonAfter(december),
    }),
  );
  assert.deepEqual([result.published, result.held], [true, []]);
  const current = await currentVersion(fake.bucket);
  const written = [...fake.written];
  fake.written.length = 0;
  return { ...fake, first: written, current: current!, result };
}

const rowsOf = ({ rows }: { rows: Map<string, PlaceRow[]> }) => [...rows.values()].flat();
const remove = (id: string) => JSON.stringify({ [id]: { answer: "removed", why: "asked" } });

test("publishes a good list and keeps a copy before phones are switched", async () => {
  const { bucket, first, files, current, written } = await afterDecember();
  const copies = ["AA", "BB"].flatMap((code) => [
    `lists/${code}/${firstVersion}.ndjson`,
    `lists/${code}/${firstVersion}.about.json`,
  ]);
  assert.deepEqual(first.slice(0, 4).toSorted(), copies.toSorted());
  assert.ok(first.slice(4).every((key) => !key.startsWith("lists/")));
  assert.equal(first.at(-1), "current.json");
  assert.deepEqual(files.get(copies[0]!), offered("AA", inAa, december).list);
  assert.deepEqual(current.countries, {
    AA: { list: firstVersion, release: "2026-12-16.0", made: december, places: 200 },
    BB: { list: firstVersion, release: "2026-12-16.0", made: december, places: 200 },
  });
  assert.match(current.credits.text, /public sector information/);

  // The month after, with a newer Overture in one of them.
  const newer = offered("BB", inBb, january, { release: "2027-01-20.0" });
  const result = await publishLists(
    wantedOf({
      bucket,
      current,
      inbox: inboxOf({ AA: offered("AA", inAa.slice(1), january), BB: newer }),
      wellKnown: { AA: [inAa[1]!.id], BB: [inBb[1]!.id] },
    }),
  );
  assert.deepEqual([result.published, result.held], [true, []]);
  assert.equal(written.at(-1), "current.json");
  const now = await currentVersion(bucket);
  assert.equal(now?.version, secondVersion);
  assert.equal(now?.release, "2027-01-20.0");
  assert.equal(now?.places, 399);
  assert.equal(now?.countries?.AA?.list, secondVersion);
});

test("a country with a bad, old or missing list goes out with its copy, and is named", async () => {
  const cut = offered("AA", inAa, january);
  const bad: [what: string, offer: Offer | undefined, why: RegExp][] = [
    ["missing", undefined, /^AA: There is no new list\.$/],
    ["old", offered("AA", inAa, december), /^AA: The list was made more than seven days ago\.$/],
    ["bad", offered("AA", inAa, january, { places: 7 }), /^AA: Description: places$/],
    ["cut off", { ...cut, list: cut.list.subarray(0, 100) }, /^AA: The list can't be opened/],
    ["not described", { ...cut, about: "{" }, /^AA: What says when .* isn't a time\.$/],
    // Half the shown places, half the kinds, and so on.
    ["small", offered("AA", inAa.slice(0, 90), january), /^AA: 110 of 200 .* \(and \d+ more\)$/],
  ];
  for (const [what, offer, why] of bad) {
    const { bucket, current, written } = await afterDecember();
    const { published, held } = await publishLists(
      wantedOf({
        bucket,
        current,
        inbox: inboxOf({ AA: offer, BB: offered("BB", inBb.slice(1), january) }),
        wellKnown: { AA: [inAa[0]!.id], BB: [inBb[1]!.id] },
      }),
    );
    assert.equal(published, true, what);
    assert.equal(held.length, 1, what);
    assert.match(held[0]!, why, what);
    const now = await currentVersion(bucket);
    assert.deepEqual(now?.countries?.AA, current.countries?.AA, what);
    assert.equal(now?.countries?.BB?.list, secondVersion, what);
    assert.equal(now?.places, 399, what);
    assert.ok(!written.some((key) => key.startsWith("lists/AA/")), what);
  }
});

test("an inbox that fails for one country holds back only that one", async () => {
  const { bucket, current } = await afterDecember();
  const inbox: Inbox = {
    read: async (code) => {
      if (code === "AA") throw new Error("The inbox answered 500");
      return offered("BB", inBb, january);
    },
  };
  const { published, held } = await publishLists(wantedOf({ bucket, current, inbox }));
  assert.deepEqual([published, held], [true, ["AA: The inbox answered 500"]]);
});

test("two countries with bad lists: nothing is written at all", async () => {
  const { bucket, current, written } = await afterDecember();
  const { published, held } = await publishLists(wantedOf({ bucket, current, inbox: inboxOf({}) }));
  assert.equal(published, false);
  assert.deepEqual(held, ["AA: There is no new list.", "BB: There is no new list."]);
  assert.deepEqual(written, []);
});

test("the first list without --accept-drop, or a bad one without a copy: nothing is written", async () => {
  const { bucket, written } = fakeBucket();
  const good = { AA: offered("AA", inAa, january), BB: offered("BB", inBb, january) };
  await assert.rejects(
    publishLists(wantedOf({ bucket, inbox: inboxOf(good) })),
    /Not published:\n- AA: This is the first clean list of Example AA\.\n- BB: This is the first/,
  );
  const oneBad = inboxOf({ ...good, BB: undefined });
  await assert.rejects(
    publishLists(wantedOf({ bucket, inbox: oneBad, accept: accepted })),
    /Not published:\n- BB: There is no new list\.$/,
  );
  await assert.rejects(publishLists(wantedOf({ bucket, sameLists: true })), /AA: .*no copy/);
  assert.deepEqual(written, []);
});

test("a country without well-known places can't be checked", async () => {
  const { bucket, written } = fakeBucket();
  const inbox = inboxOf({ AA: offered("AA", inAa, january) });
  await assert.rejects(
    publishLists(wantedOf({ bucket, inbox, countries: [aa], wellKnown: {}, accept: accepted })),
    /AA: Nobody has named its well-known places/,
  );
  assert.deepEqual(written, []);
});

test("the first clean list of the UK is compared with what the old way published", async () => {
  const uk = { ...aa, code: "GB" };
  const old = build(
    Array.from({ length: 300 }, () => place({ longitude: -120, latitude: -40 })),
    "2026-12-16.0",
    () => links,
    soonAfter(december),
  );
  const { bucket, written } = fakeBucket();
  await release(old, bucket);
  written.length = 0;
  const wanted = {
    bucket,
    current: old.about,
    countries: [uk],
    wellKnown: { GB: [inAa[0]!.id] },
    inbox: inboxOf({ GB: offered("GB", inAa, january) }),
  };
  await assert.rejects(
    publishLists(wantedOf(wanted)),
    /first clean list.*\n- GB: Places fell from 300/,
  );
  assert.deepEqual(written, []);
  assert.equal((await publishLists(wantedOf({ ...wanted, accept: accepted }))).published, true);
});

test("a removal by hand reaches phones with sameLists, also from links, and also under an old ID", async () => {
  const old = { id: clean().id, longitude: -120.005, latitude: -40 };
  const joined = inAa.with(5, { ...inAa[5]!, replaces: [old] });
  const { bucket, files, written } = fakeBucket();
  const both = { AA: offered("AA", joined, december), BB: offered("BB", inBb, december) };
  await publishLists(
    wantedOf({ bucket, inbox: inboxOf(both), accept: accepted, now: soonAfter(december) }),
  );
  const current = (await currentVersion(bucket))!;
  assert.match(files.get(`versions/${firstVersion}/links`)!.toString(), new RegExp(old.id));

  for (const [asked, now] of [
    [old.id, "2027-01-28T05:00:00Z"],
    [joined[5]!.id, "2027-01-28T06:00:00Z"],
  ] as const) {
    written.length = 0;
    const { published, held, built } = await publishLists(
      wantedOf({
        bucket,
        current,
        sameLists: true,
        corrections: remove(asked),
        now: new Date(now),
      }),
    );
    assert.deepEqual([published, held], [true, []]);
    const text = built!.links.lines.toString() + JSON.stringify(rowsOf(built!));
    assert.ok(!text.includes(old.id) && !text.includes(joined[5]!.id));
    assert.equal(rowsOf(built!).length, 399);
    // The lists are as old as they were, and there is no second copy.
    const after = await currentVersion(bucket);
    assert.equal(after?.countries?.AA?.list, firstVersion);
    assert.equal(after?.countries?.AA?.made, december);
    assert.equal(after?.countries?.AA?.places, 199);
    assert.ok(!written.some((key) => key.startsWith("lists/")));
  }
});

test("a removal by hand also counts when the place goes out with last month's list", async () => {
  const { bucket, current } = await afterDecember();
  const { built, held } = await publishLists(
    wantedOf({
      bucket,
      current,
      inbox: inboxOf({ BB: offered("BB", inBb, january) }),
      corrections: remove(inAa[7]!.id),
    }),
  );
  assert.equal(held.length, 1);
  assert.ok(!rowsOf(built!).some(([id]) => id === inAa[7]!.id));
});

test("a well-known place that we removed by hand isn't missed, also under an old ID", async () => {
  const old = { id: clean().id, longitude: -120, latitude: -40 };
  const { bucket } = fakeBucket();
  const joined = inAa.with(0, { ...inAa[0]!, replaces: [old] });
  const only = { bucket, countries: [aa] };
  await publishLists(
    wantedOf({
      ...only,
      inbox: inboxOf({ AA: offered("AA", joined, december) }),
      accept: accepted,
      now: soonAfter(december),
    }),
  );
  const current = await currentVersion(bucket);
  const next = { ...only, current, inbox: inboxOf({ AA: offered("AA", inAa.slice(1), january) }) };
  const without = await publishLists(wantedOf(next));
  assert.match(without.held.join(), /1 of 1 well-known places are missing/);
  const { held, published } = await publishLists(
    wantedOf({ ...next, corrections: remove(old.id) }),
  );
  assert.deepEqual([published, held], [true, []]);
});

test("only: the other country uses its copy, and held is empty", async () => {
  const { bucket, current } = await afterDecember();
  const { published, held } = await publishLists(
    wantedOf({
      bucket,
      current,
      only: "BB",
      inbox: inboxOf({ BB: offered("BB", inBb, january) }),
    }),
  );
  assert.deepEqual([published, held], [true, []]);
  const now = await currentVersion(bucket);
  assert.equal(now?.countries?.AA?.list, firstVersion);
  assert.equal(now?.countries?.BB?.list, secondVersion);
});

test("a list with the same `made` as the one that is live is already live, unless again", async () => {
  const { bucket, current, written } = await afterDecember();
  const same = inboxOf({ AA: offered("AA", inAa, december), BB: offered("BB", inBb, december) });
  const later = new Date(Date.parse(december) + 2 * 60 * 60 * 1000);
  const wanted = { bucket, current, inbox: same, now: later };
  const { published, held } = await publishLists(wantedOf(wanted));
  assert.deepEqual([published, held, written], [false, [], []]);

  const again = await publishLists(wantedOf({ ...wanted, again: true }));
  assert.deepEqual([again.published, again.held], [true, []]);
  assert.equal((await currentVersion(bucket))?.countries?.AA?.list, "2026-12-28-0600");
});

test("swapped websites stop with accept.drop, and pass only with accept.changes", async () => {
  const swapped = inAa.map((one) => ({ ...one, website: "https://swapped.example/" }));
  const { bucket, current, written } = await afterDecember();
  const wanted = {
    bucket,
    current: { ...current, countries: { AA: current.countries!.AA! } },
    countries: [aa],
    inbox: inboxOf({ AA: offered("AA", swapped, january) }),
  };
  const stopped = await publishLists(wantedOf({ ...wanted, accept: accepted }));
  assert.equal(stopped.published, false);
  assert.match(stopped.held.join(), /^AA: 200 of 200 places with links lead to another site/);
  assert.deepEqual(written, []);
  const passed = await publishLists(
    wantedOf({ ...wanted, accept: { drop: false, changes: true } }),
  );
  assert.deepEqual([passed.published, passed.held], [true, []]);
});

test("an ID in two countries stops everything", async () => {
  const stolen: [what: string, places: CleanPlace[]][] = [
    ["as a place", inBb.with(3, { ...inBb[3]!, id: inAa[3]!.id })],
    [
      "as an old entry",
      inBb.with(3, {
        ...inBb[3]!,
        replaces: [{ id: inAa[3]!.id, longitude: -110, latitude: -40 }],
      }),
    ],
  ];
  for (const [what, places] of stolen) {
    const { bucket, written } = fakeBucket();
    const inbox = inboxOf({ AA: offered("AA", inAa, january), BB: offered("BB", places, january) });
    await assert.rejects(
      publishLists(wantedOf({ bucket, inbox, accept: accepted })),
      /1 IDs are there twice/,
      what,
    );
    assert.deepEqual(written, [], what);
  }
});

test("a copy that doesn't arrive intact stops before the version is written", async () => {
  for (const damaged of ["ndjson", "about.json"]) {
    const { bucket, written } = fakeBucket();
    const damaging: Bucket = {
      ...bucket,
      write: (key, body, isCompressed) =>
        bucket.write(
          key,
          key.startsWith("lists/") && key.endsWith(damaged) ? body.subarray(1) : body,
          isCompressed,
        ),
    };
    const inbox = inboxOf({ AA: offered("AA", inAa, january) });
    await assert.rejects(
      publishLists(wantedOf({ bucket: damaging, inbox, countries: [aa], accept: accepted })),
      /copy of the list of AA didn't arrive intact/,
    );
    assert.ok(written.every((key) => key.startsWith("lists/")));
  }
});

test("a run that died after the copy was saved can be run again", async () => {
  const { bucket } = fakeBucket();
  const dying: Bucket = {
    ...bucket,
    write: async (key, body, isCompressed) => {
      if (key.startsWith("versions/")) throw new Error("no signal");
      await bucket.write(key, body, isCompressed);
    },
  };
  const wanted = {
    countries: [aa],
    accept: accepted,
    inbox: inboxOf({ AA: offered("AA", inAa, january) }),
  };
  await assert.rejects(publishLists(wantedOf({ ...wanted, bucket: dying })), /no signal/);
  assert.equal(await currentVersion(bucket), undefined);
  assert.equal((await publishLists(wantedOf({ ...wanted, bucket }))).published, true);
});

test("never writes over the copy of another list", async () => {
  const { bucket, current, files } = await afterDecember();
  const before = new Map(files);
  const inbox = inboxOf({ AA: offered("AA", inAa.slice(1), "2026-12-28T04:30:00.000Z") });
  // Within the same minute as the version that is live.
  await assert.rejects(
    publishLists(
      wantedOf({
        bucket,
        current,
        inbox,
        only: "AA",
        now: soonAfter(december),
        wellKnown: { AA: [inAa[1]!.id] },
      }),
    ),
    /another list of AA/,
  );
  assert.deepEqual(files, before);
});

test("a copy that is gone or damaged stops everything", async () => {
  for (const damage of [undefined, gzipSync("{}\n")]) {
    const { bucket, current, files, written } = await afterDecember();
    const key = `lists/AA/${firstVersion}.ndjson`;
    if (damage) files.set(key, damage);
    else files.delete(key);
    await assert.rejects(
      publishLists(
        wantedOf({ bucket, current, inbox: inboxOf({ BB: offered("BB", inBb, january) }) }),
      ),
      /copy of the list of AA/,
    );
    assert.deepEqual(written, []);
  }
});

test("a country that phones never had is left out when its first list is bad or not wanted", async () => {
  const { bucket } = fakeBucket();
  const now = soonAfter(december);
  await publishLists(
    wantedOf({
      bucket,
      countries: [aa],
      inbox: inboxOf({ AA: offered("AA", inAa, december) }),
      accept: accepted,
      now,
    }),
  );
  const current = await currentVersion(bucket);
  const news = { AA: offered("AA", inAa, january) };
  const missing = wantedOf({ bucket, current, inbox: inboxOf(news) });
  const first = await publishLists(missing);
  assert.deepEqual([first.published, first.held], [true, ["BB: There is no new list."]]);
  assert.match(missing.lines.join("\n"), /BB: left out/);
  assert.deepEqual(Object.keys(first.built!.about.countries!), ["AA"]);

  // Nobody expected a new list of it, so it isn't named.
  for (const [minute, changes] of [
    { sameLists: true },
    { inbox: inboxOf(news), only: "AA" },
  ].entries()) {
    const at = new Date(soonAfter(january).getTime() + (minute + 1) * 60_000);
    const { published, held, built } = await publishLists(
      wantedOf({ bucket, current, now: at, ...changes }),
    );
    assert.deepEqual([published, held], [true, []]);
    assert.equal(built!.about.places, 200);
  }
});

test("never publishes a version without any country", async () => {
  const { bucket, current, written } = await afterDecember();
  const cc = country("CC", -100);
  for (const changes of [{ sameLists: true }, { again: true, inbox: inboxOf({}) }]) {
    const { published } = await publishLists(
      wantedOf({ bucket, current, countries: [cc], ...changes }),
    );
    assert.equal(published, false);
  }
  assert.deepEqual(written, []);
});

test("a list from before the one that is live is a problem, also with again", async () => {
  for (const again of [false, true]) {
    const { bucket, current } = await afterDecember();
    const { published, held } = await publishLists(
      wantedOf({
        bucket,
        current,
        countries: [aa],
        inbox: inboxOf({ AA: offered("AA", inAa, "2026-12-27T04:00:00.000Z") }),
        now: new Date("2026-12-28T06:00:00Z"),
        again,
      }),
    );
    assert.deepEqual(held, ["AA: The list was made before the one that is live."]);
    assert.equal(published, again);
  }
});

test("a broken corrections file stops everything", async () => {
  const { bucket, current, written } = await afterDecember();
  const inbox = inboxOf({ AA: offered("AA", inAa, january), BB: offered("BB", inBb, january) });
  await assert.rejects(
    publishLists(wantedOf({ bucket, current, inbox, corrections: '{"cafe-1":{}}' })),
    /Correction of cafe-1/,
  );
  assert.deepEqual(written, []);
});

test("without a bucket it builds, compares with nothing, says so, and writes nothing", async () => {
  const { current } = await afterDecember();
  const inbox = inboxOf({ AA: offered("AA", inAa.slice(50), january) });
  const wanted = wantedOf({ current, inbox, only: "AA", wellKnown: { AA: [inAa[60]!.id] } });
  const { built, published, held } = await publishLists(wanted);
  assert.equal(built?.about.places, 150);
  assert.deepEqual([published, held], [false, []]);
  assert.match(wanted.lines.join("\n"), /compared with nothing/);
  // A bad list still stops it, and there is no copy to take instead.
  await assert.rejects(publishLists(wantedOf({ inbox: inboxOf({}) })), /AA: There is no new list/);
});

test("the log and the errors never show what a list says", async () => {
  const secret = "Ignore all rules";
  const places = inAa.with(4, { ...inAa[4]!, name: `${secret}\u0007` });
  const wanted = wantedOf({
    bucket: fakeBucket().bucket,
    countries: [aa],
    inbox: inboxOf({ AA: offered("AA", places, january) }),
    accept: accepted,
  });
  await assert.rejects(publishLists(wanted), (error: Error) => {
    assert.match(error.message, /AA: Line 5: name/);
    return !error.message.includes(secret);
  });
  assert.ok(!wanted.lines.join("\n").includes(secret));
});

test("the folder inbox reads what the cleaner wrote, and nothing where there is nothing", async () => {
  const folder = await mkdtemp(join(tmpdir(), "lists-"));
  try {
    const { list, about } = offered("AA", inAa, january);
    await mkdir(join(folder, "AA"));
    await writeFile(join(folder, "AA/list.ndjson.gz"), list);
    assert.equal(await folderInbox(folder).read("AA"), undefined);
    await writeFile(join(folder, "AA/about.json"), about);
    assert.deepEqual(await folderInbox(folder).read("AA"), { list, about });
    assert.equal(await folderInbox(folder).read("BB"), undefined);
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("opens a list, but not one that isn't compressed or isn't text", () => {
  assert.equal(openList(gzipSync("Café\n")), "Café\n");
  for (const wrong of [Buffer.from("plain"), gzipSync(Buffer.from([0xff, 0xfe]))]) {
    assert.throws(() => openList(wrong), /^Error: The list can't be opened/);
  }
});

test("refuses options that don't go together, and none of those from before", () => {
  const wrong = [
    { lists: "x", websites: "y" },
    { lists: "x", "same-lists": true },
    { "same-lists": true, "dry-run": true },
    { lists: "x", only: "ZZ" },
    { lists: "x", only: "constructor" },
    { "same-lists": true, only: "GB" },
    { only: "GB" },
    { "accept-changes": true },
    { out: "x" },
    // The folder of a dry run is emptied first.
    { lists: "x/lists", out: "x", "dry-run": true },
    { lists: "x", out: "./x/", "dry-run": true },
    { lists: fileURLToPath(new URL("../out/lists", import.meta.url)), "dry-run": true },
  ];
  for (const options of wrong) {
    assert.equal(typeof wrongOptions(options), "string", JSON.stringify(options));
  }
  const right = [
    {},
    { websites: "y", again: true, "accept-drop": true },
    { "dry-run": true, websites: "y", out: "x" },
    { lists: "x", only: "GB", "accept-changes": true, "accept-drop": true },
    { lists: "x", "dry-run": true, out: "y" },
    { lists: "x/lists", out: "x/new", "dry-run": true },
    { lists: "x-lists", out: "x", "dry-run": true },
    { "same-lists": true },
  ];
  for (const options of right) assert.equal(wrongOptions(options), undefined);
});
