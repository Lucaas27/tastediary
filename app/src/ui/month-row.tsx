import { useIsFocused, useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { useMemo } from "react";
import { useNamed } from "../people";
import { type Entry, today } from "../places";
import { lastRecap, recapCounts, recapName } from "../recap";
import { useTheme } from "../theme";
import { CardRow } from "./card-row";

/** "Your December" at the top of Taste. Nothing at all until a month that is over had enough visits. */
export function MonthRow({ entries }: { entries: Entry[] }) {
  const { colours } = useTheme();
  const router = useRouter();
  const people = useNamed();
  // Taste stays open under the menu, so it looks again at the day when someone comes back to it.
  useIsFocused();
  const day = today();
  const recap = useMemo(() => lastRecap(entries, people, day), [entries, people, day]);
  if (!recap) return null;
  const { month, best, photos } = recap;
  const title = `Your ${recapName(month)}`;
  const counts = recapCounts(recap);
  return (
    <CardRow
      photo={photos[0]}
      kind={best.place.kind}
      title={title}
      lines={[counts]}
      label={`${title}, ${counts}`}
      onPress={() => router.push({ pathname: "/month", params: { month } })}
      style={{ marginTop: 14, marginHorizontal: 20 }}
    >
      <ChevronRight size={20} color={colours.muted} />
    </CardRow>
  );
}
