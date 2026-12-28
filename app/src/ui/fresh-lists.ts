import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useProfile } from "../account";
import { refreshLists, useLists } from "../lists";
import { refreshSharing } from "../sharing";
import { wordsFor } from "./work";

/** The lists as the phone last heard them, asked for again each time the screen is shown. */
export function useFreshLists() {
  const personId = useProfile()?.id;
  const [asking, setAsking] = useState(personId !== undefined);
  const [problem, setProblem] = useState<string>();
  const refresh = useCallback(async () => {
    setAsking(true);
    // Requests wait among the lists. Without them, the lists are still worth showing.
    refreshSharing().catch(() => undefined);
    try {
      await refreshLists();
      setProblem(undefined);
    } catch (error) {
      setProblem(wordsFor(error));
    } finally {
      setAsking(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (personId) void refresh();
    }, [personId, refresh]),
  );
  return { ...useLists(), asking, problem, refresh: () => void refresh() };
}
