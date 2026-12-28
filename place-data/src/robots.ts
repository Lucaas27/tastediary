import { robotName } from "./safe-get.ts";

/** What a site's robots.txt lets us do, read as RFC 9309 says. */
export type Robots = {
  allows(path: string): boolean;
  /** Seconds to leave between two requests, if it asks for that. */
  delay: number;
};

export const everything: Robots = { allows: () => true, delay: 0 };
export const nothing: Robots = { allows: () => false, delay: 0 };

type Group = { names: string[]; rules: { allow: boolean; path: string }[]; delay: number };

export function readRobots(text: string): Robots {
  const groups: Group[] = [];
  let group: Group | undefined;
  let isNaming = false;
  for (const line of text.split(/[\r\n]+/, 5000)) {
    const [, field = "", value = ""] = /^\s*([a-z-]+)\s*:([^#]*)/i.exec(line) ?? [];
    const said = value.trim();
    const name = field.toLowerCase();
    if (name === "user-agent") {
      if (!group || !isNaming) groups.push((group = { names: [], rules: [], delay: 0 }));
      group.names.push(said.toLowerCase());
      isNaming = true;
    } else if (group && (name === "allow" || name === "disallow")) {
      isNaming = false;
      if (said) group.rules.push({ allow: name === "allow", path: said });
    } else if (group && name === "crawl-delay") {
      isNaming = false;
      group.delay = Math.max(0, Number(said) || 0);
    }
  }
  const ours = groups.filter(({ names }) => names.includes(robotName));
  const used = ours.length > 0 ? ours : groups.filter(({ names }) => names.includes("*"));
  const rules = used.flatMap((one) => one.rules);
  return {
    delay: Math.max(0, ...used.map((one) => one.delay)),
    // The longest rule that fits decides, and "allow" wins a draw.
    allows: (path) =>
      rules
        .filter((rule) => fits(rule.path, path))
        .toSorted((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0]
        ?.allow ?? true,
  };
}

/**
 * Whether a path starts like a rule, in which "*" is anything and a "$" at the end is the end. Not made
 * into a regular expression: a stranger wrote it, and some of those take forever.
 */
function fits(rule: string, path: string) {
  const isWhole = rule.endsWith("$");
  const parts = (isWhole ? rule.slice(0, -1) : rule).split("*");
  const [first = "", ...others] = parts;
  if (!path.startsWith(first)) return false;
  let at = first.length;
  for (const [index, part] of others.entries()) {
    if (isWhole && index === others.length - 1) return path.slice(at).endsWith(part);
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return !isWhole || at === path.length;
}
