import { db } from "./db";

type Setting =
  | "look"
  | "sign-in-offered"
  | "town"
  | "notices"
  | "waiting-since"
  | "draft"
  | "rules-asked"
  | "nearby-hidden"
  | "discover"
  | "voice"
  | "voice-server"
  | "order"
  | "order-server"
  | "taste"
  /** Only older versions kept this. It still goes when someone signs out. */
  | "taste-asked"
  | "having"
  | "kinds-corrected"
  | "learned-dishes"
  | "surprise-server"
  | "surprise-alerts"
  | "surprise-clues"
  | "surprise-draft"
  | "surprises-planned"
  | "surprise-invitations"
  | "plans"
  | "plan-alerts"
  | "weekly-reminder"
  | "weekly-reminder-when"
  | "weekly-reminder-since"
  | "monthly-recap"
  /** Dishes whose best someone looks for before they had one. See best-dishes.ts. */
  | "best-dishes";

export function readSetting(name: Setting) {
  return db.getAllSync<{ value: string }>("SELECT value FROM settings WHERE name = ?", [name])[0]
    ?.value;
}

export function saveSetting(name: Setting, value: string) {
  db.runSync("INSERT OR REPLACE INTO settings (name, value) VALUES (?, ?)", [name, value]);
}

export function forgetSetting(name: Setting) {
  db.runSync("DELETE FROM settings WHERE name = ?", [name]);
}
