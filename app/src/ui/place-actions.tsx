import { useRouter } from "expo-router";
import { Plus } from "lucide-react-native";
import { useState } from "react";
import { type LayoutChangeEvent, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Start } from "../draft";
import type { PlaceInfo } from "../places";
import { Button } from "./button";
import { PlanVisit } from "./plan-lines";
import { Fade } from "./rim";

/** How much room a page needs to leave for one row of buttons at the bottom, without the phone's own edge. */
export const actionsHeight = 130;

/** The room a page leaves for the buttons at its bottom, which take two rows when the text is large. */
export function useActionsRoom() {
  const insets = useSafeAreaInsets();
  const [room, setRoom] = useState(insets.bottom + actionsHeight);
  const onLayout = ({ nativeEvent }: LayoutChangeEvent) => setRoom(nativeEvent.layout.height + 26);
  return { room, onLayout };
}

/** The buttons at the bottom of a place's page. */
export function PlaceActions({
  place,
  start,
  onLayout,
}: {
  place: PlaceInfo;
  /** Where the form starts from. Planning needs a place that is on this phone. */
  start: Start;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { placeId, overtureId } = start;
  return (
    <View
      pointerEvents="box-none"
      onLayout={onLayout}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 10,
        paddingTop: 48,
        paddingHorizontal: 20,
        paddingBottom: Math.max(insets.bottom, 14),
      }}
    >
      <Fade />
      <Button
        label="Log a visit"
        icon={Plus}
        // Most of the row, and all of it when the other one goes below.
        style={{ flexGrow: 4, borderRadius: 18, paddingHorizontal: 14 }}
        onPress={() => router.push({ pathname: "/log", params: start })}
      />
      {placeId || overtureId ? (
        <PlanVisit
          place={place}
          start={placeId ? { placeId } : { overtureId }}
          isShort
          style={{ flexGrow: 1, borderRadius: 18, paddingHorizontal: 14 }}
        />
      ) : null}
    </View>
  );
}
