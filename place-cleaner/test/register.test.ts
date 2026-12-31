import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { download, matcher, readCouncil, type Registered } from "../src/register.ts";
import { tidied } from "./fixtures.ts";

const xml = await readFile(new URL("register.xml", import.meta.url), "utf8");

let made = 0;

/** A café at the door of `tidied()`. */
const entry = (changes: Partial<Registered> = {}): Registered => ({
  id: `${++made}`,
  council: "901",
  name: "Test Café",
  type: "Restaurant/Cafe/Canteen",
  street: "1 Example Street, Manchester",
  postcode: "M1 1AA",
  position: { longitude: -2.2374, latitude: 53.4809 },
  isHome: false,
  ...changes,
});

const home = (changes: Partial<Registered> = {}) =>
  entry({ street: "", postcode: "", position: undefined, isHome: true, ...changes });

/** About so many metres north of `tidied()`. */
const north = (metres: number) => ({ longitude: -2.2374, latitude: 53.4809 + metres / 111_195 });

test("reads an entry, and knows a home by its missing address", () => {
  assert.deepEqual(readCouncil(xml), [
    {
      id: "1",
      council: "901",
      name: "Salt & Example",
      type: "Restaurant/Cafe/Canteen",
      street: "Unit 2, 12 Example Street, Manchester",
      postcode: "M1 1AA",
      position: { longitude: -2.2374, latitude: 53.4809 },
      isHome: false,
    },
    {
      id: "2",
      council: "901",
      name: "Tasty Test Bakes",
      type: "Other catering premises",
      street: "",
      postcode: "",
      isHome: true,
    },
    {
      id: "3",
      council: "901",
      name: "The Example Arms",
      type: "Pub/bar/nightclub",
      street: "Mill Lane",
      postcode: "M1 1AB",
      isHome: false,
    },
  ]);
});

test("refuses a file that was cut off, is empty or is something else", () => {
  assert.throws(() => readCouncil(xml.slice(0, xml.lastIndexOf("<EstablishmentDetail>"))));
  assert.throws(() => readCouncil(xml.replace("<ItemCount>3<", "<ItemCount>4<")));
  assert.throws(() => readCouncil("<html><body>Back soon</body></html>"));
  assert.throws(() =>
    readCouncil("<FHRSEstablishment><Header><ItemCount>0</ItemCount></Header></FHRSEstablishment>"),
  );
});

test("matches by name within 150 m, or by name and postcode", () => {
  const near = entry({ postcode: "M1 9ZZ", position: north(140) });
  assert.equal(matcher([near], "en").find(tidied()), near);
  const far = entry({ postcode: "M1 9ZZ", position: north(160) });
  assert.equal(matcher([far], "en").find(tidied()), undefined);
  const unplaced = entry({ position: undefined });
  assert.equal(matcher([unplaced], "en").find(tidied({ postcode: "m11aa" })), unplaced);
  const other = entry({ name: "Another Café" });
  assert.equal(matcher([other], "en").find(tidied()), undefined);
});

test("doesn't match the same name in another town", () => {
  const elsewhere = entry({ postcode: "LS1 1AA", position: { longitude: -1.55, latitude: 53.8 } });
  assert.equal(matcher([elsewhere], "en").find(tidied()), undefined);
});

test("takes the same name before one with its street added, then the nearest", () => {
  const added = entry({ name: "Test Café Example Street" });
  const further = entry({ position: north(90) });
  const nearer = entry({ position: north(50) });
  assert.equal(matcher([added, further, nearer], "en").find(tidied()), nearer);
  assert.equal(matcher([added], "en").find(tidied()), added);
});

test("takes a longer name for the same one only at the very same door", () => {
  const longer = entry({ name: "Test Café Pizza and Grill" });
  assert.equal(matcher([longer], "en").find(tidied()), longer);
  assert.equal(
    matcher([longer], "en").find(tidied({ name: "Test Café Pizza and Grill House" })),
    longer,
  );
  const cafe = entry({ name: "Café Pizza and Grill" });
  assert.equal(matcher([cafe], "en").find(tidied({ name: "Caf" })), undefined);
  assert.equal(matcher([longer], "en").find(tidied({ street: "3 Example Street" })), undefined);
  assert.equal(matcher([longer], "en").find(tidied({ street: "Example Street" })), undefined);
});

test("takes a slip or another ending for the same one only at the very same door", () => {
  const find = (registered: string, name: string, changes = {}) =>
    matcher([entry({ name: registered })], "en").find(tidied({ name, ...changes })) !== undefined;
  assert.ok(find("Quuxos Tea Rooms", "Quuxo's Tearoom"));
  assert.ok(find("Quuxos Kitchen", "Quuxo Pizza & Grill"));
  assert.ok(find("Quuxo Noodles", "The Little Quuxo Noodles"));
  assert.ok(!find("Quuxos Kitchen", "Quuxo Pizza & Grill", { street: "3 Example Street" }));
  // What they share is about food, or is the town.
  assert.ok(!find("Pizza Palace", "Pizza Corner"));
  assert.ok(!find("Manchester Noodles", "Manchester Kebabs"));
  assert.ok(!find("Quuxo Noodles", "Corge Noodles"));
});

test("a word that many names have doesn't make two of them one", () => {
  const golden = Array.from({ length: 51 }, (_, n) =>
    entry({ name: `Golden ${n}`, street: `${n + 10} Other Street` }),
  );
  const wok = entry({ name: "Golden Wok" });
  assert.equal(matcher([wok], "en").find(tidied({ name: "Golden Fryer" })), wok);
  assert.equal(matcher([wok, ...golden], "en").find(tidied({ name: "Golden Fryer" })), undefined);
});

test("doesn't take half a postcode for the same place", () => {
  const vague = entry({ postcode: "M1", position: undefined });
  assert.equal(matcher([vague], "en").find(tidied({ postcode: "M1" })), undefined);
  assert.equal(matcher([vague], "en", ["902"]).isRead(tidied({ postcode: "M1" })), false);
});

test("knows a company by the name that it trades as", () => {
  for (const name of ["Made Up Ltd T/A Test Café", "Made Up Ltd trading as The Test Cafe"]) {
    const company = entry({ name });
    assert.equal(matcher([company], "en").find(tidied()), company);
    assert.equal(matcher([company], "en").find(tidied({ name: "Made Up" })), company);
  }
});

test("matches a home only by a name that one entry in the register has", () => {
  const place = tidied({ name: "Tasty Bakes" });
  const baker = home({ name: "Tasty Bakes Ltd" });
  const cafe = entry();
  assert.equal(matcher([baker, cafe], "en").find(place), baker);
  const two = [baker, home({ name: "Tasty Bakes" }), cafe];
  assert.equal(matcher(two, "en").find(place), undefined);
  const shopElsewhere = entry({ name: "Tasty Bakes", postcode: "LS1 1AA", position: north(9000) });
  assert.equal(matcher([baker, cafe, shopElsewhere], "en").find(place), undefined);
});

test("doesn't match a home of a council that has nothing near the place", () => {
  const place = tidied({ name: "Tasty Bakes" });
  const baker = home({ name: "Tasty Bakes", council: "902" });
  const here = entry({ postcode: "M1 2BB", position: north(500) });
  assert.equal(matcher([baker, here], "en").find(place), undefined);
  const theirs = entry({ postcode: "M1 3CC", position: north(900), council: "902" });
  assert.equal(matcher([baker, here, theirs], "en").find(place), baker);
});

test("matches a home only of a council that is known to be around the place", () => {
  const far = home({ name: "Tasty Bakes", council: "902" });
  const cafe = entry();
  for (const postcode of ["", "M1", "ZE1 1AA"]) {
    const place = tidied({ name: "Tasty Bakes", postcode });
    assert.equal(matcher([far, cafe], "en").find(place), undefined);
    // Nobody is around, so nothing says whose council it is.
    assert.equal(matcher([far], "en").find(place), undefined);
    const own = home({ name: "Tasty Bakes" });
    assert.equal(matcher([own, cafe], "en").find(place), own);
  }
});

test("prefers a public entry to a home with the same name", () => {
  const shop = entry();
  assert.equal(matcher([home(), shop], "en").find(tidied()), shop);
});

test("takes a school or a factory only when nothing else fits", () => {
  const school = entry({ type: "School/college/university" });
  const cafe = entry({ position: north(100) });
  assert.equal(matcher([school, cafe], "en").find(tidied()), cafe);
  assert.equal(matcher([school], "en").find(tidied()), school);
});

test("finds who has the same number and street now", () => {
  const now = entry({ name: "New Place", street: "1 Example St, Manchester" });
  const door = matcher(
    [
      now,
      entry({ street: "2 Example Street" }),
      entry({ street: "Unit 4, 1 Example Street" }),
      entry({ type: "Manufacturers/packers" }),
      entry({ postcode: "LS1 1AA", position: north(9000) }),
      home(),
    ],
    "en",
  );
  assert.deepEqual(door.atDoor(tidied()), [now]);
  assert.deepEqual(door.atDoor(tidied({ street: "Example Street" })), []);
});

test("finds everyone at a number and street, whatever their unit or type", () => {
  const all = [
    entry({ name: "New Place", street: "1 Example St, Manchester" }),
    entry({ street: "Unit 4, 1 Example Street" }),
    entry({ type: "Manufacturers/packers" }),
  ];
  const others = [
    entry({ street: "2 Example Street" }),
    entry({ postcode: "LS1 1AA", position: north(9000) }),
    home(),
  ];
  const register = matcher([...all, ...others], "en");
  assert.deepEqual(register.atNumber(tidied()), all);
  assert.deepEqual(register.atNumber(tidied({ street: "Unit 9, 1 Example Street" })), all);
  assert.deepEqual(register.atNumber(tidied({ street: "Example Street" })), []);
});

test("says whose council it is by the nearest entry around the same postcode", () => {
  const near = entry({ postcode: "M1 2BB", position: north(300) });
  const further = entry({ postcode: "M1 3CC", position: north(900), council: "902" });
  const nearest = entry({ postcode: "M2 1AA", position: north(200), council: "903" });
  const register = matcher([further, near, nearest], "en");
  assert.equal(register.councilNear(tidied({ name: "Nobody's" })), "901");
  assert.equal(register.councilNear(tidied({ postcode: "ZE1 1AA", ...north(90_000) })), undefined);
});

test("counts a place as read only when no failed council could have it", () => {
  const other = entry({ name: "Another Café" });
  const nobody = tidied({ name: "Nobody's" });
  assert.equal(matcher([other], "en").isRead(tidied({ postcode: "ZE1 1AA" })), true);
  const register = matcher([other], "en", ["902"]);
  // The same postcode is read, but the rest of M1 may be the failed council's.
  assert.equal(register.isRead(nobody), true);
  assert.equal(register.isRead(tidied({ postcode: "M1 2BB" })), false);
  assert.equal(register.isRead(tidied({ postcode: "" })), false);
  // It was found, so its council was read.
  assert.equal(register.isRead(tidied({ name: "Another Café", postcode: "" })), true);
  assert.equal(matcher([], "en").isRead(nobody), false);
});

test("matches no home while a council is missing, and says that it wasn't read", () => {
  const place = tidied({ name: "Tasty Bakes" });
  const all = [home({ name: "Tasty Bakes" }), entry()];
  // The café has the same postcode, so without the home this place would count as read.
  assert.equal(matcher(all, "en").isRead(place), true);
  const register = matcher(all, "en", ["902"]);
  assert.equal(register.find(place), undefined);
  assert.equal(register.isRead(place), false);
  assert.equal(register.isRead(tidied({ name: "Nobody's" })), true);
  // A shop with that name is found all the same.
  const shop = entry({ name: "Tasty Bakes" });
  assert.equal(matcher([...all, shop], "en", ["902"]).isRead(place), true);
});

test("says whether a council was read, also one that is no longer listed", () => {
  const register = matcher([entry()], "en", ["902"], ["901"]);
  assert.equal(register.hasRead("901"), true);
  assert.equal(register.hasRead("902"), false);
  assert.equal(register.hasRead("903"), false);
});

// The agency's site, made up.

const site = "https://ratings.food.gov.uk";
const fileOf = (code: string) => `${site}/api/open-data-files/FHRS${code}en-GB.xml`;
const link = (code: string, name: string) =>
  `<td><a href="/api/open-data-files/FHRS${code}en-GB.xml">${name} (English language)</a></td>`;
const page = [
  link("901", "Exampleton"),
  link("902", "Salt &amp; Made-up"),
  link("903", "Nowhere"),
  link("901", "Exampleton again"),
  '<a href="/api/open-data-files/FHRS901cy-GB.xml">Exampleton (Welsh language)</a>',
  '<a href="https://elsewhere.example/api/open-data-files/FHRS904en-GB.xml">Not theirs</a>',
  '<a href="/api/open-data-files/FHRS../../905en-GB.xml">Not a code</a>',
  '<a href="/api/open-data-files/FHRS906en-GB.xml?to=1">Not a file</a>',
].join("\n");

/** Answers from a list, and notes what was asked for and how long we waited. */
async function pretend(t: TestContext, answers: Record<string, () => Response>) {
  const folder = await mkdtemp(join(tmpdir(), "register-"));
  t.after(() => rm(folder, { recursive: true }));
  const asked: string[] = [];
  const waits: number[] = [];
  const get = async (url: string) => {
    asked.push(url);
    return (answers[url] ?? (() => new Response("", { status: 404 })))();
  };
  const wait = async (ms: number) => void waits.push(ms);
  return { folder, asked, waits, options: { get, wait, fewest: 2 } };
}

const allThree = (): Record<string, () => Response> => ({
  [`${site}/open-data`]: () => new Response(page),
  [fileOf("901")]: () => new Response(xml),
  [fileOf("902")]: () => new Response(xml.replaceAll("901", "902")),
  [fileOf("903")]: () => new Response(xml.replaceAll("901", "903")),
});

test("says which councils failed", async (t) => {
  const answers = { ...allThree(), [fileOf("902")]: () => new Response("", { status: 500 }) };
  const { folder, asked, waits, options } = await pretend(t, answers);
  const register = await download(folder, options);
  assert.deepEqual(register.councils, ["901", "903"]);
  assert.deepEqual(register.failed, ["902"]);
  assert.equal(register.names.get("902"), "Salt & Made-up");
  assert.deepEqual([...register.reasons], [["902", `${fileOf("902")} answered 500`]]);
  assert.equal(register.entries.length, 6);
  // Only the English files on the agency's own site, each once, and a second try for what failed.
  const files = [fileOf("901"), fileOf("902"), fileOf("902"), fileOf("903")];
  assert.deepEqual(asked.toSorted(), [...files, `${site}/open-data`].toSorted());
  assert.deepEqual(waits, [10_000]);
});

test("a second try that works counts", async (t) => {
  let tries = 0;
  const { folder, options } = await pretend(t, {
    ...allThree(),
    [fileOf("902")]: () => new Response(++tries === 1 ? xml.slice(0, 900) : xml),
  });
  assert.deepEqual((await download(folder, options)).failed, []);
});

test("reads a folder that has the files, and asks only for the ones it lacks", async (t) => {
  const { folder, asked, options } = await pretend(t, allThree());
  const first = await download(folder, options);
  assert.deepEqual((await readdir(folder)).toSorted(), [
    "901.xml",
    "902.xml",
    "903.xml",
    "open-data.html",
  ]);
  asked.length = 0;
  assert.deepEqual(await download(folder, options), first);
  assert.deepEqual(asked, []);
  await rm(join(folder, "902.xml"));
  await writeFile(join(folder, "903.xml"), xml.slice(0, 900));
  assert.deepEqual(await download(folder, options), first);
  assert.deepEqual(asked.toSorted(), [fileOf("902"), fileOf("903")]);
});

test("says that the register can't be read when too few councils could", async (t) => {
  const down = await pretend(t, {});
  await assert.rejects(
    download(down.folder, down.options),
    /can't be read: .*open-data answered 404/,
  );
  const { folder, options } = await pretend(t, allThree());
  const few = { ...options, fewest: 4 };
  await assert.rejects(download(folder, few), /can't be read: its page lists 3 councils/);
  const files = await pretend(t, { [`${site}/open-data`]: () => new Response(page) });
  await assert.rejects(
    download(files.folder, files.options),
    /can't be read: 0 of 3 councils.*FHRS90[123]en-GB.xml answered 404/,
  );
});

test("stops at a file that is too large", async (t) => {
  const { folder, options } = await pretend(t, {
    ...allThree(),
    [fileOf("903")]: () => new Response(xml.padEnd(5000)),
  });
  const register = await download(folder, { ...options, largest: 4000 });
  assert.deepEqual(register.failed, ["903"]);
});

test("four at a time", async (t) => {
  const codes = Array.from({ length: 12 }, (_, index) => `${901 + index}`);
  const { folder, options } = await pretend(t, {});
  let now = 0;
  let most = 0;
  const get = async (url: string) => {
    if (url.endsWith("/open-data")) return new Response(codes.map((c) => link(c, c)).join(""));
    most = Math.max(most, ++now);
    await new Promise((done) => setTimeout(done, 5));
    now--;
    return new Response(xml);
  };
  const register = await download(folder, { ...options, get });
  assert.deepEqual(register.councils, codes);
  // How many are open at the same moment depends on how fast the folder answers.
  assert.ok(most > 1 && most <= 4, `${most} at once`);
});
