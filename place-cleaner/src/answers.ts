import { toListed, type Listed } from "./clean-list.ts";
import { correct, correctionFor, type Correction } from "./corrections.ts";
import { decide } from "./decide.ts";
import type { Joined } from "./join.ts";
import { isWorse, settle, type Remembered } from "./memory.ts";
import type { Together } from "./together.ts";
import type { Cleaned, Decision, Evidence, Reason } from "./types.ts";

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
export function withAnswers(
  before: Map<string, Remembered>,
  decided: Decided[],
  corrections: Map<string, Correction>,
) {
  for (const { remember } of decided) {
    const answer = correctionFor(remember, corrections)?.answer;
    if (!answer) continue;
    // Also those that it replaces now, or they would seem to be gone when it is removed.
    for (const { id } of [remember, ...remember.replaces]) {
      const old = before.get(id);
      if (old && (id === remember.id || old.answer !== "removed"))
        before.set(id, { ...old, answer });
    }
  }
  return before;
}

export const removed = (reason: Reason): Decision => ({ answer: "removed", reason, sure: 0 });

/** The rules, then what last month allows, then what we changed by hand. The memory doesn't keep the last. */
export function decideOne(
  { place: joined, evidence, link, isInRegister, registerSaid, replacesHome, isDouble }: Together,
  known: Map<string, Remembered>,
  corrections: Map<string, Correction>,
  { language, release, isFirst }: { language: string; release: string; isFirst: boolean },
): Decided {
  const before = known.get(joined.id);
  const { isMaybeDouble: _, replaces, ...place } = joined;
  const now = isDouble ? removed("double") : decide(joined, evidence, language);
  const { decision, waiting } = isDouble
    ? { decision: now, waiting: undefined }
    : before && (evidence.missing === 1 || isOldNews(now, before, joined, evidence, language))
      ? asItWas(before, place.confidence)
      : settle(now, before, release, isFirst);

  // A new entry goes on with what we knew of those that it replaces. So does one that was a double until now.
  const isKnown = before && before.reason !== "double";
  const replaced = isKnown ? [] : replaces.flatMap(({ id }) => known.get(id) ?? []);
  const earlier = [...(before ? [before] : []), ...replaced];
  // The entry of the register, its council and what was said of it stay together.
  const own = { registerId: evidence.registerId, registerSaid, council: evidence.council };
  // Never from a home: the ID that we knew can be of an entry that has lost its address since.
  const inherited = replacesHome ? undefined : earlier.find((old) => old.registerId);
  const last = isInRegister || own.registerId || !inherited ? own : inherited;
  const council = last.council ?? earlier.find((old) => old.council)?.council;
  const remember: Remembered = {
    id: place.id,
    answer: decision.answer,
    reason: decision.reason,
    ...(waiting && { waiting }),
    // Also after the register lost it, or a second release couldn't say so again.
    wasInRegister: isInRegister || earlier.some((old) => old.wasInRegister),
    // From an entry that it replaces too, as the evidence of both was put together.
    ...(evidence.register === "home"
      ? { wasHome: true, ...(evidence.isPremises && { wasPremises: true }) }
      : {
          ...(last.registerId && { registerId: last.registerId }),
          ...(last.registerSaid && { registerSaid: last.registerSaid }),
        }),
    ...(evidence.isReplacedAtDoor && { wasReplaced: true }),
    ...(council && { council }),
    missing: evidence.missing,
    firstRelease: earlier.map((old) => old.firstRelease).toSorted()[0] ?? release,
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
  const corrected = correct(cleaned, correctionFor(joined, corrections));
  const { answer, reason, sure } = corrected;
  return {
    remember,
    decision: { answer, reason, sure },
    ...(answer !== "removed" && { listed: toListed(corrected) }),
  };
}

/**
 * Whether a worse answer rests on what the register said last time. A month in which it wasn't read can't
 * say that again, so the answer goes on waiting.
 */
function isOldNews(
  now: Decision,
  before: Remembered,
  place: Joined,
  evidence: Evidence,
  language: string,
) {
  const { register, lastRegister } = evidence;
  // Having been in it only speaks for a place.
  if (register !== "unread" || lastRegister === "public" || !isWorse(now, before)) return false;
  const unread = { ...evidence, lastRegister: undefined, isReplacedAtDoor: false };
  return decide(place, unread, language).reason !== now.reason;
}

/**
 * Missing from one release changes nothing. An answer that waits goes on waiting: a release without the
 * place can't say it again.
 */
function asItWas({ answer, reason, waiting }: Remembered, confidence: number) {
  const least = reason === "good-evidence" ? 0.9 : 0.5;
  const sure = { shown: Math.max(least, confidence), search: 0.4, removed: 0 }[answer];
  return { decision: { answer, reason, sure }, waiting };
}

/** Removed places that Overture left out. They stay in the memory for a while, in case they come back. */
export function keptOnly(rows: Together[], before: Map<string, Remembered>) {
  const here = new Set(rows.map(({ place }) => place.id));
  return [...before.values()]
    .filter(({ id }) => !here.has(id))
    .map((old): Decided => ({
      remember: { ...old, missing: old.missing + 1 },
    }))
    .filter(({ remember }) => remember.missing <= forgottenAfter);
}
