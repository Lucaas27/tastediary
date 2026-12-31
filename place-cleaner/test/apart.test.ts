import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const src = new URL("../src/", import.meta.url);

// This project stands apart from the app, the server and place-data.
test("nothing in src/ imports from outside this project", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((name) =>
    name.endsWith(".ts"),
  );
  assert.ok(files.length > 0);
  for (const name of files) {
    const text = readFileSync(new URL(name, src), "utf8");
    assert.doesNotMatch(text, /(from|import\s*\(?)\s*["'][^"']*\.\.\/\.\.\//, name);
  }
});
