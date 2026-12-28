// Tests what Claude Code may not do here: .claude/hooks/guard.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../../.claude/hooks/guard.mjs", import.meta.url));
const { whyNot } = await import(guard);

// A made-up repository with one shipped database step and one that is new.
const repo = mkdtempSync(join(tmpdir(), "guard-"));
after(() => rmSync(repo, { recursive: true }));
const git = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=a", "-c", "user.email=a@b.c", ...args]);
for (const folder of ["server/migrations", "scripts", "app"]) mkdirSync(join(repo, folder), { recursive: true });
writeFileSync(join(repo, "scripts/one-at-a-time.sh"), "");
writeFileSync(join(repo, "server/migrations/0001_a.sql"), "SELECT 1;");
git("init", "-q");
git("add", ".");
git("commit", "-qm", "a", "--no-verify");
git("update-ref", "refs/remotes/origin/main", "HEAD");
writeFileSync(join(repo, "server/migrations/0002_b.sql"), "SELECT 2;");
writeFileSync(join(repo, "body.md"), "What changed\n\nGenerated with [Claude Code](https://claude.com)\n");

const command = (line, cwd = repo) => whyNot({ tool_name: "Bash", tool_input: { command: line }, cwd });
const file = (path, tool = "Edit") => whyNot({ tool_name: tool, tool_input: { file_path: path }, cwd: repo });

test("a database step that has shipped stays as it is", () => {
  assert.match(file(join(repo, "server/migrations/0001_a.sql")), /shipped/);
  assert.match(file("server/migrations/0001_a.sql", "Write"), /shipped/);
  assert.equal(file(join(repo, "server/migrations/0002_b.sql")), null);
  assert.equal(file(join(repo, "server/migrations/0003_c.sql"), "Write"), null);
  assert.equal(file(join(repo, "app/index.ts")), null);
  assert.equal(file("/nowhere/at/all.sql"), null);
});

test("a simulated iPhone is named by its ID", () => {
  for (const line of [
    "xcrun simctl install booted a.app",
    'xcrun simctl openurl "booted" app://x',
    "cd app && xcrun simctl io booted screenshot a.png",
  ]) {
    assert.match(command(line), /booted/, line);
  }
  assert.equal(command("xcrun simctl list devices booted"), null);
  assert.equal(command("xcrun simctl install 1234-ABCD a.app"), null);
});

test("heavy work goes through the queue, and the full checks to GitHub", () => {
  for (const line of [
    "cd app && npm run ios",
    "npm run test:upgrade 2>&1 | tail -5",
    "npm --prefix app run test:main-path",
    "npx expo run:ios --device X",
    "xcodebuild build -scheme A",
  ]) {
    assert.match(command(line), /queue/, line);
  }
  for (const line of ["npm run check", "CI=1 npm test", "cd app && npm test", "npm --prefix server run check"]) {
    assert.match(command(line), /^GitHub runs the full checks/, line);
  }
  for (const line of [
    "scripts/one-at-a-time.sh npm run check",
    "cd app && ../scripts/one-at-a-time.sh npm run ios",
    "npm test -- test/account.test.ts",
    "npm run typecheck",
    "npm run checkout",
    "npm run format",
    "xcodebuild -version",
    'aicommit "say that npm run check passed; npm test too" </dev/null',
    "cat > notes.md <<'END'\nnpm run check\nxcrun simctl boot booted\nEND\necho done",
    "grep 'npm test' package.json",
  ]) {
    assert.equal(command(line), null, line);
  }
  assert.equal(command("npm run ios", tmpdir()), null, "only where there is a queue");
});

test("a pull request carries no AI attribution", () => {
  for (const line of [
    'gh pr create --title a --body "b\n\nGenerated with [Claude Code](https://claude.com)"',
    "gh pr edit 3 --body-file body.md",
    "gh pr create --body \"$(cat <<'END'\nWhat changed\n\nCo-Authored-By: Claude <a@b.c>\nEND\n)\"",
  ]) {
    assert.match(command(line), /attribution/, line);
  }
  for (const line of [
    'gh pr create --title a --body "The guard stops Co-Authored-By lines"',
    'aicommit "no Co-Authored-By: Claude line" </dev/null && gh pr create --fill',
    'gh pr create --body "Co-Authored-By: Ana <a@b.c>"',
    "gh pr view 3",
  ]) {
    assert.equal(command(line), null, line);
  }
});

test("Claude Code is told why, with the code that blocks", () => {
  const run = (input) => spawnSync(process.execPath, [guard], { input: JSON.stringify(input), encoding: "utf8" });
  const blocked = run({ tool_name: "Bash", tool_input: { command: "npm test" }, cwd: repo });
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /^Blocked: /);
  assert.equal(run({ tool_name: "Bash", tool_input: { command: "ls" }, cwd: repo }).status, 0);
});
