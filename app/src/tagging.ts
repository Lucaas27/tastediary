import { sameName } from "./names";
import { sharerCalled } from "./people";
import { countOf, listed, mostTagged, type SharedWith, shareVisits, type Visit } from "./places";
import { nameOnPhone, type Sharer, sharesMeals } from "./sharing";

// Naming someone you share meals with on a visit shows them that visit. There is no switch, so whatever
// saves a visit must first say who will see it.

/**
 * Who of these people sees a visit. `tagged` is for those whose name is new on it. Whoever was on it
 * `before` stays as they were, so that changing an earlier visit never shares it by itself.
 */
export function whoSees(
  people: string[],
  sharers: Sharer[],
  before: Pick<Visit, "people" | "sharedWith"> = { people: [] },
) {
  const typed = people.map((name) => name.trim()).filter(Boolean);
  const kept = (before.sharedWith ?? []).filter(
    ({ id, name, agreement }) =>
      typed.includes(name) &&
      sharers.some((one) => one.id === id && sharesMeals(one) && one.agreement === agreement),
  );
  const tagged = typed
    .filter((name) => !before.people.some((other) => sameName(other, name)))
    .flatMap((name): SharedWith[] => {
      const sharer = sharerCalled(name, sharers);
      return sharer?.agreement && sharesMeals(sharer)
        ? [{ id: sharer.id, name, agreement: sharer.agreement }]
        : [];
    })
    .slice(0, Math.max(0, mostTagged - kept.length));
  const ids = new Set([...kept, ...tagged].map(({ id }) => id));
  return {
    names: sharers.filter(({ id }) => ids.has(id)).map(nameOnPhone),
    /** Those on it who don't see it. Nobody else sees their names. */
    others: typed.filter((name) => !ids.has(sharerCalled(name, sharers)?.id ?? "")),
    tagged,
  };
}

/** "Ana, Tom and Kim", or "Ana, Tom, Kim and 4 others". `others` are those without a name. */
export function upToThree(names: string[], others = 0) {
  const shown = names.length + others <= 4 ? names : names.slice(0, 3);
  const more = names.length + others - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${countOf(more, "other")}` : listed(shown);
}

/** Those of `names` who see a visit only because it tags them, and not as part of the meal. */
export const notAtMeal = (names: string[], atMeal: string[], sharers: Sharer[]) =>
  sharers
    .filter((one) => !atMeal.includes(one.id) && names.includes(nameOnPhone(one)))
    .map(nameOnPhone);

/** Says who will see a visit, or nothing when nobody else does. */
export function seenWords({
  names,
  others,
  isPart = false,
}: Pick<ReturnType<typeof whoSees>, "names" | "others"> & {
  /** Whether it is part of someone's meal. `names` are then those who weren't at that. */
  isPart?: boolean;
}) {
  if (isPart) {
    const more = names.length > 0 ? `, and so will ${upToThree(names)}` : "";
    return `Everyone who was there will see it${more}.`;
  }
  if (names.length === 0) return undefined;
  const rest =
    others.length === 0
      ? ""
      : others.length === 1
        ? ` Only you see ${others[0]}’s name.`
        : " Only you see the other names.";
  return `${upToThree(names)} will see this visit.${rest}`;
}

/** Whether someone you share meals with sees this visit by now. */
export const isSharedWith = ({ sharedWith = [] }: Visit, { id, agreement }: Sharer) =>
  sharedWith.some((one) => one.id === id && one.agreement === agreement);

/** Shares earlier visits with someone who is on them. */
export const shareEarlier = (ids: string[], sharer: Sharer) =>
  shareVisits(ids, ({ people }) => whoSees(people, [sharer]).tagged);
