import { analyzeCommits } from "@semantic-release/commit-analyzer";
import semver from "semver";

// The version is the iPhone app's, so a change to only these parts doesn't raise it.
const elsewhere = ["server", "place-data", "place-cleaner"];
const preset = "conventionalcommits";

/** The app's next version, from the commits since its last one. Null if none of them raises it. */
export async function nextVersion(last, commits) {
  const type = await analyzeCommits(
    { preset, releaseRules: elsewhere.map((scope) => ({ scope, release: false })) },
    { cwd: import.meta.dirname, commits, logger: { log() {} } },
  );
  return type && semver.inc(last, type);
}

const headings = { feat: "New", fix: "Fixed", perf: "Fixed" };
const title = "# What's new in TasteDiary\n";

/** Without those that another one took back, by the line that `git revert` writes. */
function withoutTakenBack(commits) {
  const isTakenBack = ({ hash }) =>
    commits.some(
      (one) =>
        one.message.split("\n").includes(`This reverts commit ${hash}.`) && !isTakenBack(one),
    );
  return commits.filter((commit) => !isTakenBack(commit));
}

/** What people see in a release: the app's new features and fixes, in words that suit the App Store. */
export function notes(commits) {
  const found = { New: [], Fixed: [] };
  for (const { message } of withoutTakenBack(commits)) {
    const [, type, scope, summary] = message.match(/^(\w+)(?:\(([^)]*)\))?!?: (.+)/) ?? [];
    if (Object.hasOwn(headings, type ?? "") && !elsewhere.includes(scope)) {
      found[headings[type]].push(`- ${sentence(summary)}`);
    }
  }
  const parts = Object.entries(found).filter(([, lines]) => lines.length > 0);
  if (parts.length === 0) return "Small improvements.\n";
  return `${parts.map(([heading, lines]) => `### ${heading}\n\n${lines.join("\n")}`).join("\n\n")}\n`;
}

/** Starts with a capital, except for a name such as iPhone. */
const sentence = (text) =>
  /^[a-z][A-Z]/.test(text) ? text : text.charAt(0).toUpperCase() + text.slice(1);

/** The whole changelog, with this version at the top. */
export function addToChangelog(changelog, version, day, text) {
  if (!changelog.startsWith(title)) throw new Error("CHANGELOG.md doesn't start as expected");
  return `${title}\n## ${version} (${day})\n\n${text}${changelog.slice(title.length)}`;
}
