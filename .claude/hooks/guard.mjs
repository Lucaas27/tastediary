// Claude Code runs this before each command and file change. It stops a few slips that are easy to
// make and hard to undo, and says what to do instead. It catches mistakes, not someone who tries to
// get round it. The reasons are in AGENTS.md. Tests: release/test/guard.test.js
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const git = (folder, ...args) =>
  execFileSync("git", ["-C", folder, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

const root = (folder) => {
  try {
    return git(folder, "rev-parse", "--show-toplevel");
  } catch {
    return null;
  }
};

/** Each command in a line, without the text it only passes on, such as a message or a file's lines. */
function commandsIn(line) {
  return line
    .replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, "$3")
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, (text) => (/\s/.test(text) ? "TEXT" : text.slice(1, -1)))
    .replace(/\\\n/g, " ")
    .split(/&&|\|\||[;|&\n()]/)
    .map((one) => one.trim().replace(/^(?:(?:\w+=\S*|command|env|exec|time|nohup|then|do|else)\s+)+/, ""));
}

const queue = "scripts/one-at-a-time.sh";
// Every check and test of a project. GitHub runs these, unless a test file is named.
const everything = /^npm (?:(?:--prefix|-C) \S+ )?(?:run |run-script )?(?:check|test)(?=\s|$)(?!.*\.test\.)/;
const heavy = [
  /^npm (?:(?:--prefix|-C) \S+ )?(?:run |run-script )?(?:ios|test:\S+)(?=\s|$)/,
  /^npx expo run:ios\b/,
  /^xcodebuild\b(?!.*(?:-version|-list|-show\w+))/,
];

const attribution =
  /co-authored-by:.*(?:claude|anthropic|codex|openai|copilot|cursor|gemini)|generated (?:with|by) \W{0,3}(?:claude|codex|copilot|cursor|gemini)|claude\.ai\/code\/session/i;

/** What a pull request's command would publish, with the files it reads its description from. */
function published(line, folder) {
  let text = line.replace(/\baicommit\s+(?:"(?:[^"\\]|\\.)*"|'[^']*')/g, "");
  for (const [, , file] of line.matchAll(/(?:--body-file|-F)[ =](['"]?)([^\s'"]+)\1/g)) {
    const path = resolve(folder, file);
    if (existsSync(path)) text += `\n${readFileSync(path, "utf8")}`;
  }
  return text;
}

function checkCommand(line, folder) {
  const commands = commandsIn(line);
  if (commands.some((one) => /\bsimctl (?!list\b).*\bbooted\b/.test(one))) {
    return "`booted` can be the simulated iPhone that holds the user's own entries. Name the one you made by its ID.";
  }
  const top = root(folder);
  if (top && existsSync(join(top, queue))) {
    const inFront = `put ${join(top, queue)} in front of that command`;
    if (commands.some((one) => everything.test(one))) {
      return `GitHub runs the full checks on each pull request. Here, run only the tests for what you changed. If you need all of them on this Mac, ${inFront}.`;
    }
    if (commands.some((one) => heavy.some((kind) => kind.test(one)))) {
      return `Heavy work waits in one queue on this Mac, so ${inFront}.`;
    }
  }
  if (commands.some((one) => /^gh pr (?:create|edit)\b/.test(one)) && attribution.test(published(line, folder))) {
    return "Pull requests here carry no AI attribution. Take that line out of the description.";
  }
  return null;
}

/** A database step that is on `main` has run on the live server, and never runs there again. */
function checkFile(path) {
  let folder = dirname(path);
  if (!path.endsWith(".sql") || !existsSync(folder)) return null;
  folder = realpathSync(folder);
  const top = root(folder);
  if (!top) return null;
  const file = relative(top, join(folder, basename(path)));
  if (!file.startsWith("server/migrations/")) return null;
  try {
    git(top, "cat-file", "-e", `origin/main:${file}`);
  } catch {
    return null;
  }
  return `${file} has shipped, so a change to it would never run. Add a new step after the last one.`;
}

/** Why this must not happen, or null if it may. */
export function whyNot({ tool_name: tool, tool_input: input = {}, cwd = process.cwd() }) {
  if (tool === "Bash") return checkCommand(input.command ?? "", cwd);
  const path = input.file_path;
  return path ? checkFile(isAbsolute(path) ? path : resolve(cwd, path)) : null;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const reason = whyNot(JSON.parse(readFileSync(0, "utf8")));
  if (reason) {
    console.error(`Blocked: ${reason}`);
    process.exit(2);
  }
}
