import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { AccountProblem, useProfile } from "../account";
import { useHidden } from "../hidden-scores";
import { type Group, groupPlaces } from "../list-places";
import { type PublicList, readPublicList } from "../lists";
import { hearLinks } from "../shared-links";
import { wordsFor } from "./work";

/** Someone else's public list, asked for again each time the screen comes into view. */
export function usePublicList(id: string) {
  const me = useProfile()?.id;
  const [list, setList] = useState<PublicList>();
  const [problem, setProblem] = useState<string>();
  const [isGone, setIsGone] = useState(false);
  const load = useCallback(async () => {
    try {
      const fresh = await readPublicList(id);
      setList(fresh);
      setProblem(undefined);
      void hearLinks(
        `/public/lists/${id}`,
        fresh.entries.map(({ place }) => place),
      );
    } catch (error) {
      if (error instanceof AccountProblem && error.reason === "no_list") {
        // What was here is private now, so it goes from the screen too.
        setList(undefined);
        setIsGone(true);
      } else setProblem(wordsFor(error));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      if (me) void load();
    }, [me, load]),
  );

  const group = useMemo<Group>(
    () => ({
      listId: id,
      me,
      ownerId: list?.ownerId,
      people: list?.people ?? [],
      guests: list?.guests,
      asOf: list?.asOf,
      isPublic: true,
      reload: load,
    }),
    [id, me, list, load],
  );
  const hidden = useHidden();
  const places = useMemo(() => groupPlaces(list?.entries ?? [], hidden), [list, hidden]);
  return { me, list, group, places, problem, isGone, load };
}
