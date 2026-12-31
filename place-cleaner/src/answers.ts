import { toListed, type Listed } from "./clean-list.ts";
import { correct, type Correction } from "./corrections.ts";
import { decide } from "./decide.ts";
import { settle, type Remembered } from "./memory.ts";
import type { Together } from "./together.ts";
import type { Cleaned, Decision, Reason } from "./types.ts";

// The fifth stage: the answer for each place, and what to remember of it.

export type Decided = {
  remember: Remembered;
  /** With the corrections. A place that is only kept in the memory has none. */
  decision?: Decision;
  listed?: Listed;
};

/** After this many releases without it, a removed place is forgotten. Otherwise the memory never stops growing. */
const forgottenAfter = 12;

/** What we changed by hand is no surprise, so the answers from before get it too. */
export function withAnswers(before: Map<string, Remembered>, corrections: Map<string, Correction>) {
  for (const [id, { answer }] of corrections) {
    const old = before.get(id);
    if (old && answer) before.set(id, { ...old, answer });
  }
  return before;
}

export const removed = (reason: Reason): Decision => ({ answer: "removed", reason, sure: 0 });

/** The rules, then what last month allows, then what we changed by hand. The memory doesn't keep the last. */
export function decideOne(
  { place: joined, evidence, link, isInRegister, isDouble }: Together,
  before: Remembered | undefined,
  correction: Correction | undefined,
  { language, release, isFirst }: { language: string; release: string; isFirst: boolean },
): Decided {
  const { isMaybeDouble: _, replaces, ...place } = joined;
  const now = isDouble ? removed("double") : decide(joined, evidence, language);
  const { decision, waiting } = isDouble
    ? { decision: now, waiting: undefined }
    : before && evidence.missing === 1
      ? asItWas(before, now)
      : settle(now, before, release, isFirst);

  const remember: Remembered = {
    id: place.id,
    answer: decision.answer,
    reason: decision.reason,
    ...(waiting && { waiting }),
    // Also after the register lost it, or a second release couldn't say so again.
    wasInRegister: isInRegister || (before?.wasInRegister ?? false),
    ...(evidence.register === "home" && { wasHome: true }),
    ...(evidence.council && { council: evidence.council }),
    missing: evidence.missing,
    firstRelease: before?.firstRelease ?? release,
    lastRelease: before && evidence.missing > 0 ? before.lastRelease : release,
    place,
    replaces,
  };
  if (isDouble) return { remember, decision };

  const { website: _website, ...rest } = place;
  const { menu } = evidence;
  const cleaned: Cleaned = {
    ...rest,
    ...(link && { website: link }),
    ...(menu && { menu }),
    replaces,
    ...decision,
  };
  const corrected = correct(cleaned, correction);
  const { answer, reason, sure } = corrected;
  return {
    remember,
    decision: { answer, reason, sure },
    ...(answer !== "removed" && { listed: toListed(corrected) }),
  };
}

/**
 * Missing from one release changes nothing. An answer that waits goes on waiting: a release without the
 * place can't say it again.
 */
function asItWas({ answer, reason, waiting }: Remembered, now: Decision) {
  const least = reason === "good-evidence" ? 0.9 : 0.5;
  const sure = { shown: Math.max(least, now.sure), search: 0.4, removed: 0 }[answer];
  return { decision: { answer, reason, sure }, waiting };
}

/** Removed places that Overture left out. They stay in the memory for a while, in case they come back. */
export function keptOnly(rows: Together[], before: Map<string, Remembered>, isNewRelease: boolean) {
  const here = new Set(rows.map(({ place }) => place.id));
  return [...before.values()]
    .filter(({ id }) => !here.has(id))
    .map((old): Decided => ({
      remember: { ...old, missing: old.missing + Number(isNewRelease) },
    }))
    .filter(({ remember }) => remember.missing <= forgottenAfter);
}
