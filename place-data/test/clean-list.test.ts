import assert from "node:assert/strict";
import { test } from "node:test";
import { readCleanList, tooOld, type CleanPlace } from "../src/clean-list.ts";
import { countries } from "../src/countries.ts";
import { clean, listFile } from "./fixtures.ts";

const uk = countries.GB!;
const anotherId = "00000000-0000-4000-9000-000000000001";
const old = { id: anotherId, longitude: -2.2375, latitude: 53.481 };

test("reads a sound list, and leaves out fields it doesn't know", () => {
  const one = clean({
    food: "breakfast",
    website: "https://cafe.example/",
    menu: "https://cafe.example/menu",
    instagram: "https://www.instagram.com/cafe",
    replaces: [old],
  });
  const two = clean({ answer: "search", reason: "maybe-closed", sure: 0.4 });
  const { text, about } = listFile([one, two], { later: 1 });
  const later = text
    .replace('{"id"', '{"later":1,"id"')
    .replace(`{"id":"${anotherId}"`, `{"later":1,"id":"${anotherId}"`);
  assert.notEqual(later, text);
  assert.deepEqual(readCleanList(later, about, uk), {
    country: "GB",
    release: "2026-12-16.0",
    made: "2026-12-28T04:00:00.000Z",
    commit: "0123abc",
    places: [one, two],
  });
});

test("knows every reason that the cleaner gives", () => {
  const reasons = [
    ..."fine good-evidence overture-closed website-closed left-register replaced-at-door".split(
      " ",
    ),
    ..."closed-for-now maybe-closed one-weak-source low-score gone-from-overture".split(" "),
    ..."not-food maybe-not-food maybe-home double maybe-double by-hand".split(" "),
  ];
  assert.equal(reasons.length, 17);
  const { text, about } = listFile(reasons.map((reason) => clean({ reason })));
  assert.equal(readCleanList(text, about, uk).places.length, 17);
});

type File = { text: string; about: string };
/** A list whose second line is this. The first is always sound. */
const second = (changes: object) => listFile([clean(), clean(changes as Partial<CleanPlace>)]);
const described = (changes: object) => listFile([clean()], changes);
const twoOf = (id: string) => listFile([clean({ id }), clean({ id })]);
const same = clean();

/** What is wrong, the file, and what the error says. */
const wrong: Record<string, [file: File, error: string]> = {
  "format 2": [described({ format: 2 }), "Description: format"],
  'format "1"': [described({ format: "1" }), "Description: format"],
  "another country": [described({ country: "SE" }), "Description: country"],
  "a release that isn't one": [described({ release: "../2026-12-16.0" }), "Description: release"],
  "a time that isn't one": [described({ made: "last week" }), "Description: made"],
  "a day that doesn't exist": [
    described({ made: "2026-02-31T04:00:00.000Z" }),
    "Description: made",
  ],
  "a commit that isn't text": [described({ commit: 5 }), "Description: commit"],
  "another number of places": [described({ places: 2 }), "Description: places"],
  "another number of shown ones": [
    described({ answers: { shown: 2, search: 0 } }),
    "Description: answers.shown",
  ],
  "another number of search only": [
    described({ answers: { shown: 1, search: 1 } }),
    "Description: answers.search",
  ],
  "no answers": [described({ answers: undefined }), "Description: answers.shown"],
  "a description that isn't JSON": [
    { ...described({}), about: "secret" },
    "Description: it isn't a JSON object",
  ],
  "a description that is null": [
    { ...described({}), about: "null" },
    "Description: it isn't a JSON object",
  ],
  "a line that isn't JSON": [
    { ...described({}), text: "secret\n" },
    "Line 1: it isn't a JSON object",
  ],
  "a line that is an array": [{ ...described({}), text: "[]\n" }, "Line 1: it isn't a JSON object"],
  "an empty line": [
    { ...described({}), text: `${listFile([clean()]).text}\n` },
    "Line 2: it isn't a JSON object",
  ],
  "an ID that isn't one": [second({ id: "../current" }), "Line 2: id"],
  "an ID in capitals": [second({ id: anotherId.replace("4000", "4ABC") }), "Line 2: id"],
  "an ID twice": [twoOf(anotherId), "Line 2: id, which is there twice"],
  "an empty name": [second({ name: " " }), "Line 2: name"],
  "a name that nobody can see": [second({ name: "\u200b" }), "Line 2: name"],
  "no name": [second({ name: undefined }), "Line 2: name"],
  "a very long name": [second({ name: "a".repeat(501) }), "Line 2: name"],
  "a control character in a name": [second({ name: "Caf\u0007" }), "Line 2: name"],
  "an unknown kind": [second({ kind: "Bank" }), "Line 2: kind"],
  "an unknown food": [second({ food: "stones" }), "Line 2: food"],
  "a food that every object has": [second({ food: "constructor" }), "Line 2: food"],
  "an address that isn't text": [second({ address: null }), "Line 2: address"],
  "a control character in an address": [second({ address: "1\n2" }), "Line 2: address"],
  "a position outside the country": [second({ longitude: 2.35 }), "Line 2: longitude"],
  "a latitude outside the country": [second({ latitude: 48.85 }), "Line 2: latitude"],
  "a position that is a text": [second({ latitude: "53.4809" }), "Line 2: latitude"],
  "a website that is a program": [second({ website: "javascript:alert(1)" }), "Line 2: website"],
  "a website with a password": [
    second({ website: "https://a:b@cafe.example/" }),
    "Line 2: website",
  ],
  "a website that isn't tidy": [second({ website: "https://cafe.example" }), "Line 2: website"],
  "a website on Facebook": [
    second({ website: "https://www.facebook.com/cafe" }),
    "Line 2: website",
  ],
  "a menu that is a program": [second({ menu: "javascript:alert(1)" }), "Line 2: menu"],
  "an Instagram page written otherwise": [
    second({ instagram: "https://instagram.com/Cafe" }),
    "Line 2: instagram",
  ],
  "a removed place": [second({ answer: "removed", sure: 0 }), "Line 2: answer"],
  "an unknown reason": [second({ reason: "because" }), "Line 2: reason"],
  "a shown place that is unsure": [second({ sure: 0.49 }), "Line 2: sure"],
  "a place for search only that is too sure": [
    second({ answer: "search", sure: 0.5 }),
    "Line 2: sure",
  ],
  "a place that is surer than sure": [second({ sure: 1.01 }), "Line 2: sure"],
  "replaces that isn't a list": [second({ replaces: { length: 1 } }), "Line 2: replaces"],
  "an old entry that is null": [second({ replaces: [null] }), "Line 2: replaces"],
  "an old ID that isn't one": [second({ replaces: [{ ...old, id: "old" }] }), "Line 2: replaces"],
  "an old position that is a text": [
    second({ replaces: [{ ...old, longitude: "-2.2375" }] }),
    "Line 2: replaces",
  ],
  "an old entry more than 1 km away": [
    second({ replaces: [{ ...old, latitude: 53.4901 }] }),
    "Line 2: replaces",
  ],
  "an old ID that is a place": [
    listFile([clean({ replaces: [{ ...old, id: same.id }] }), same]),
    "Line 1: replaces, with an ID that is also a place",
  ],
  "an old ID twice": [
    listFile([clean({ replaces: [old] }), clean({ replaces: [old] })]),
    "Line 2: replaces, with an ID that is there twice",
  ],
};
// Node itself stops at these, inside `webAddress`, and nothing can catch that.
for (const site of ["a.example.\u00e9xn--caf-dma", "a.example.%C3%A9xn--caf-dma"]) {
  for (const field of ["website", "menu", "instagram"]) {
    wrong[`${field === "instagram" ? "an" : "a"} ${field} on ${site}`] = [
      second({ [field]: `https://${site}/` }),
      `Line 2: ${field}`,
    ];
  }
}
for (const [what, [{ text, about }, message]] of Object.entries(wrong)) {
  test(`refuses a list with ${what}`, () => {
    assert.throws(() => readCleanList(text, about, uk), { name: "Error", message });
  });
}

test("an error says which line and field, and never what was in it", () => {
  const { text, about } = listFile([clean({ website: "https://secret:word@cafe.example/" })]);
  for (const [list, description] of [
    [text, about],
    ["secret", about],
    [text, "secret"],
  ] as const) {
    assert.throws(
      () => readCleanList(list, description, uk),
      (error: Error) => {
        assert.match(error.message, /^(Line 1|Description): /);
        assert.doesNotMatch(error.message, /secret/);
        assert.equal(error.cause, undefined);
        return true;
      },
    );
  }
});

test("a list is too old after seven days, and one from tomorrow is wrong too", () => {
  const made = "2026-12-28T04:00:00.000Z";
  assert.equal(tooOld(made, new Date("2027-01-04T03:00:00Z")), undefined);
  assert.match(tooOld(made, new Date("2027-01-04T05:00:00Z"))!, /more than seven days/);
  assert.match(
    tooOld("2026-12-30T04:00:00.000Z", new Date("2026-12-28T04:00:00Z"))!,
    /in the future/,
  );
  assert.match(tooOld("secret", new Date(made))!, /^(?!.*secret).*isn't a time/);
});
