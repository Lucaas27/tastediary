import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { askToNotify, quietly } from "../notices";
import { askAfterSaving } from "../reminder-alerts";
import { whenNoSheet } from "./sheet";

// When the iPhone asks about notifications. See docs/adr/2026-12-28-notifications-start-on.md.

/** They just shared something, or asked someone to. From now on there is something to hear about. */
export const noteShared = () => whenNoSheet(() => void askToNotify().catch(quietly));

/** They just saved a visit. The iPhone waits until whatever shows about it is closed. */
export const noteSaved = () => whenNoSheet(() => void askAfterSaving().catch(quietly));

/** For a page with people they share with. Someone may have shared before the app asked this. */
export function useAskToNotify(hasOthers: boolean) {
  useFocusEffect(
    useCallback(() => {
      if (hasOthers) noteShared();
    }, [hasOthers]),
  );
}
