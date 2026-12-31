import { removed, type Decided } from "./answers.ts";
import { toListed } from "./clean-list.ts";
import { takeaways } from "./collect.ts";
import { isLetIn } from "./decide.ts";
import { metresBetween, plainName } from "./names.ts";
import type { Together } from "./together.ts";
import type { Decision, Reason, Tidied } from "./types.ts";

/** What place-data's `withoutJunk` lets through, all of it "fine". The others say why they aren't in. */
export function asToday(rows: Together[], release: string): Decided[] {
  const isAdded = ({ categories }: Tidied) => takeaways.includes(categories.at(-1) ?? "");
  const sameName = new Map<string, Tidied[]>();
  const note = (place: Tidied) => {
    const name = plainName(place.name);
    const others = sameName.get(name);
    if (others) others.push(place);
    else sameName.set(name, [place]);
  };
  const whyNot = (place: Tidied): Reason | undefined => {
    if (place.status === "permanently_closed") return "overture-closed";
    if (place.confidence < 0.5) return "low-score";
    return isLetIn(place) ? undefined : "not-food";
  };
  // Takeaways that were added give way to all others with their name, wherever those are in the list.
  for (const { place } of rows) if (!whyNot(place) && !isAdded(place)) note(place);
  return rows.map(({ place: joined, evidence, link }) => {
    const { isMaybeDouble: _, ...place } = joined;
    let reason = whyNot(place);
    if (!reason && isAdded(place)) {
      const others = sameName.get(plainName(place.name)) ?? [];
      if (others.some((other) => metresBetween(place, other) <= 100)) reason = "double";
      else note(place);
    }
    const decision: Decision = reason
      ? removed(reason)
      : { answer: "shown", reason: "fine", sure: place.confidence };
    const { menu } = evidence;
    const cleaned = { ...place, ...decision, website: link, ...(menu && { menu }) };
    return {
      // Nobody saves this one.
      remember: {
        id: place.id,
        answer: decision.answer,
        reason: decision.reason,
        wasInRegister: false,
        missing: 0,
        firstRelease: release,
        lastRelease: release,
        place,
        replaces: [],
      },
      decision,
      ...(!reason && { listed: toListed(cleaned) }),
    };
  });
}
