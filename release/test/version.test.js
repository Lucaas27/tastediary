import assert from "node:assert/strict";
import { test } from "node:test";
import { addToChangelog, nextVersion, notes } from "../src/version.js";

const commits = (...messages) =>
  messages.map((message, index) => ({
    message,
    hash: String(index).padStart(40, "0"),
    committerDate: "2026-12-23T12:00:00Z",
  }));

const cases = [
  ["a fix", ["fix: keep the photo"], "1.2.4"],
  ["a feature", ["feat: sort by distance"], "1.3.0"],
  ["the biggest change wins", ["fix(app): a", "feat(app): b", "docs: c"], "1.3.0"],
  ["a breaking change", ["feat!: new accounts"], "2.0.0"],
  ["a breaking change in the footer", ["fix: a\n\nBREAKING CHANGE: b"], "2.0.0"],
  ["nothing people would notice", ["docs: a", "ci: b", "chore: c"], null],
  ["only the server or the place data", ["feat(server): a", "fix(place-data)!: b"], null],
  ["only the place cleaner", ["feat(place-cleaner): x"], null],
  ["old commits and merges", ["Merge pull request #1 from a/b", "Add a map"], null],
  ["no commits", [], null],
];
for (const [name, messages, expected] of cases) {
  test(name, async () => {
    assert.equal(await nextVersion("1.2.3", commits(...messages)), expected);
  });
}

test("the notes list what changed in the app, in plain words, and nothing else", () => {
  const text = notes(
    commits(
      "feat: sort by distance\n\nWith a longer story.",
      "fix(app): keep the photo",
      "feat(app)!: iPhone calendars show your visits",
      "feat(server): accounts",
      "fix(place-data)!: towns",
      "ci: x",
      "Merge pull request #1 from a/b",
    ),
  );
  assert.equal(
    text,
    "### New\n\n- Sort by distance\n- iPhone calendars show your visits\n\n### Fixed\n\n- Keep the photo\n",
  );
});

// `commits` numbers them, and the newest comes first, as in `git log`.
const hashOf = (index) => String(index).padStart(40, "0");
const takesBack = (index) => `This reverts commit ${hashOf(index)}.`;

test("the notes leave out what a later commit in the same version took back", () => {
  const text = notes(
    commits(
      `build: leave out a fix\n\nWhy.\n\n${takesBack(2)}`,
      "fix: ask every time",
      "fix: never ask again",
      "feat: a map",
    ),
  );
  assert.equal(text, "### New\n\n- A map\n\n### Fixed\n\n- Ask every time\n");
});

test("what was taken back and then put back is in the notes", () => {
  const text = notes(
    commits(
      `revert: put it back\n\n${takesBack(1)}`,
      `revert: a map\n\n${takesBack(2)}`,
      "feat: a map",
    ),
  );
  assert.equal(text, "### New\n\n- A map\n");
});

test("only git's own line with a whole hash takes something back", () => {
  for (const body of [
    takesBack(9), // From an earlier version, so it isn't among these.
    `This reverts commit ${hashOf(1).slice(0, 12)}.`,
    `It isn't true that this reverts commit ${hashOf(1)}.`,
  ]) {
    assert.equal(notes(commits(`docs: a\n\n${body}`, "fix: b")), "### Fixed\n\n- B\n", body);
  }
});

test("leaving something out of the notes doesn't change the version", async () => {
  const all = commits(`build: a\n\n${takesBack(1)}`, "fix: b");
  assert.equal(await nextVersion("1.2.3", all), "1.2.4");
  assert.equal(notes(all), "Small improvements.\n");
});

test("a version always has some notes", () => {
  assert.equal(notes(commits("refactor!: a new shape")), "Small improvements.\n");
});

test("the changelog keeps every earlier version, below the new one", () => {
  const before = "# What's new in TasteDiary\n\n## 1.0.0 (2026-12-23)\n\nThe first version.\n";
  const after = addToChangelog(before, "1.1.0", "2026-12-24", "### New\n\n- A map\n");
  assert.equal(
    after,
    "# What's new in TasteDiary\n\n## 1.1.0 (2026-12-24)\n\n### New\n\n- A map\n\n## 1.0.0 (2026-12-23)\n\nThe first version.\n",
  );
  assert.throws(() => addToChangelog("", "1.1.0", "2026-12-24", "x"), /doesn't start/);
});
