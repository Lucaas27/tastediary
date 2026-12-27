import { useSyncExternalStore } from "react";
import { forgetSetting, readSetting, saveSetting } from "./settings";

// Whether someone turned on logging by voice, which only this phone keeps, and whether the server has
// it on, as it said last time.

const listeners = new Set<() => void>();
const watch = (changed: () => void) => {
  listeners.add(changed);
  return () => listeners.delete(changed);
};
const isOn = (name: "voice" | "voice-server") => readSetting(name) === "on";
function keep(name: "voice" | "voice-server", on: boolean) {
  saveSetting(name, on ? "on" : "off");
  for (const changed of listeners) changed();
}

export const isVoiceOn = () => isOn("voice");
export const useVoiceOn = () => useSyncExternalStore(watch, isVoiceOn);
export function turnVoice(on: boolean) {
  keep("voice", on);
  // Only voice uses it, and signing out comes past here too. See `learned-dishes.ts`.
  if (!on) forgetSetting("learned-dishes");
}

const isOnServer = () => isOn("voice-server");
export const useIsOnServer = () => useSyncExternalStore(watch, isOnServer);
export const noteServer = (on: boolean) => keep("voice-server", on);
