import { useSyncExternalStore } from "react";
import { readSetting, saveSetting } from "./settings";

// Whether someone read the first-time explanation of "What should I order?" and turned it on, which only
// this phone keeps, and whether the server has it on, as it said last time.

const listeners = new Set<() => void>();
const watch = (changed: () => void) => {
  listeners.add(changed);
  return () => listeners.delete(changed);
};
const isOn = (name: "order" | "order-server") => readSetting(name) === "on";
function keep(name: "order" | "order-server", on: boolean) {
  saveSetting(name, on ? "on" : "off");
  for (const changed of listeners) changed();
}

export const useOrderOn = () => useSyncExternalStore(watch, () => isOn("order"));
export const turnOrder = (on: boolean) => keep("order", on);

export const useIsOrderOnServer = () => useSyncExternalStore(watch, () => isOn("order-server"));
export const noteOrderServer = (on: boolean) => keep("order-server", on);
