import type { Plan } from "./plans";
import { capital, listed, toDate } from "./places";
import { dayWords } from "./surprise-words";
import { daysBetween, timeName, ukToday } from "./uk-time";

// What planned visits say, on screens, in alerts and in the message with the link.

export const planTitle = "Plan a visit";
export const seePlan = "See your plan";

// No year, because a plan is never more than one ahead.
const dateOf = (day: string, more: Intl.DateTimeFormatOptions = { month: "long" }) =>
  toDate(day)
    .toLocaleDateString("en-GB", { day: "numeric", ...more })
    .replace(",", "");
/** "Thu 7 Jan" */
export const shortDay = (day: string) => dateOf(day, { weekday: "short", month: "short" });

/** "today", "tomorrow", "on Saturday", or "on 7 January" when it is a week away or more. */
export function onDay(day: string, now = Date.now()) {
  const days = daysBetween(ukToday(now), day);
  if (days === 0 || days === 1) return dayWords(day, now);
  return `on ${days > 1 && days < 7 ? dayWords(day, now) : dateOf(day)}`;
}

/** "with Ana and Tom". A long row of names would fill the line. */
const company = (people: string[]) =>
  people.length === 0
    ? ""
    : `with ${people.length > 3 ? `${people.length} people` : listed(people)}`;

/** In the diary: "Kiln House with Ana on 7 January, 7.30pm". */
export const planLine = ({ place, people, on, at }: Plan, now?: number) =>
  [place.name, company(people), `${onDay(on, now)}, ${timeName(at)}`].filter(Boolean).join(" ");

/** Read out with "See your plan": "Planned for 7 January, 7.30pm". */
export const plannedFor = ({ on, at }: Plan, now?: number) =>
  `Planned ${onDay(on, now).replace(/^on /, "for ")}, ${timeName(at)}`;

/** In the calendar, under the place's name: "With Ana, 7.30pm". */
export const plannedRow = ({ people, at }: Plan) =>
  capital([company(people), timeName(at)].filter(Boolean).join(", "));
export const unratedRow = ({ people }: Plan) =>
  `${["Planned", company(people)].filter(Boolean).join(" ")}. How was it?`;

export const howWas = ({ place }: Plan) => `How was ${place.name}?`;
export const planAlertWords = (plan: Plan) => ({ title: howWas(plan), body: "Add your score." });

/** "Ana", "Ana and Tom" or "3 people". */
export const invitees = (people: string[]) =>
  people.length > 2 ? `${people.length} people` : listed(people);

/** Goes with the link, in an app that shows it to whoever is invited. */
export const planMessage = ({ place, on, at }: Omit<Plan, "id" | "people">, link: string) =>
  `Come to ${place.name} ${onDay(on)} at ${timeName(at)}: ${link}`;
