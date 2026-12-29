import { useRouter } from "expo-router";
import { Bookmark, Plus } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { countOf, type Kind, kindWords } from "../places";
import { useTheme } from "../theme";
import type { UkPlace } from "../uk-places";
import { Button } from "./button";
import type { Around } from "./others-around";
import { PlaceLinks } from "./place-links";
import type { Pinned } from "./places-map";
import { PlanVisit } from "./plan-lines";
import { Text } from "./text";

/** What's under the map: the place whose pin is chosen, or why there isn't one. */
export function MapSummary({
  hasPins,
  hasOthers,
  kind,
  onEveryKind,
  around,
  chosen,
  withoutPosition,
  failed,
  onShowAll,
}: {
  hasPins: boolean;
  /** Whether there are other places in view to tap. */
  hasOthers: boolean;
  /** The only kind that is shown. */
  kind?: Kind;
  onEveryKind: () => void;
  around: Around;
  chosen?: Pinned | UkPlace;
  withoutPosition: number;
  failed: boolean;
  onShowAll: () => void;
}) {
  const { colours } = useTheme();
  const isEmpty = !hasOthers && around === "ready";
  return (
    <View style={{ gap: 14, alignItems: "center" }}>
      {chosen ? (
        <ChosenPlace key={"id" in chosen ? chosen.id : chosen.overtureId} place={chosen} />
      ) : (
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          weight={600}
          size={20}
          style={{ textAlign: "center" }}
        >
          {failed
            ? "Your places are still in the list"
            : kind
              ? noneOf(kind, hasOthers ? "yours" : around)
              : hasPins
                ? "None of your places are in this area"
                : "No places on the map yet"}
        </Text>
      )}
      {!chosen && hasOthers && !failed ? (
        <Text colour={colours.muted} style={{ textAlign: "center" }}>
          Tap any place to log a visit, or to save it for later.
        </Text>
      ) : null}
      {!chosen && kind && isEmpty && !failed ? (
        <Text colour={colours.muted} style={{ textAlign: "center" }}>
          Move the map to look somewhere else.
        </Text>
      ) : null}
      {!chosen && kind && !failed ? (
        <Button
          label="Show every kind"
          tone="card"
          height={48}
          onPress={onEveryKind}
          style={{ borderRadius: 14 }}
        />
      ) : null}
      {!chosen && !kind && hasPins && !failed ? (
        <Button
          label="Show all my places"
          tone="card"
          height={48}
          onPress={onShowAll}
          style={{ borderRadius: 14 }}
        />
      ) : null}
      {!chosen && !kind && !hasPins && !hasOthers && withoutPosition === 0 ? (
        <Text size={15} colour={colours.muted} style={{ textAlign: "center" }}>
          Log a visit, or add somewhere you want to try, and its pin will show here.
        </Text>
      ) : null}
      {withoutPosition > 0 ? (
        <Text size={14} colour={colours.muted} style={{ textAlign: "center" }}>
          {withoutPosition === 1
            ? "1 place has no position yet, so it’s only in the list."
            : `${withoutPosition} places have no position yet, so they’re only in the list.`}
        </Text>
      ) : null}
    </View>
  );
}

/** Why none of a kind are under the map. It only says there are none once it has looked. */
function noneOf(kind: Kind, why: Around | "yours") {
  const words = kindWords[kind];
  return {
    yours: `None of your ${words} are in this area`,
    far: `Zoom in to see ${words} around here`,
    looking: `Looking for ${words}`,
    missing: `Couldn’t load all the ${words} here`,
    ready: `No ${words} here`,
  }[why];
}

function ChosenPlace({ place }: { place: Pinned | UkPlace }) {
  const { colours } = useTheme();
  const router = useRouter();
  return (
    <>
      <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
        <Text accessibilityRole="header" weight={600} size={28} style={{ textAlign: "center" }}>
          {place.name}
        </Text>
        <Text colour={colours.muted} style={{ textAlign: "center" }}>
          {[place.kind, place.address].filter(Boolean).join(", ")}
        </Text>
      </View>
      {/* Before the links, or a small iPhone would hide them below its edge. */}
      <View style={styles.actions}>
        {"id" in place ? (
          <Button
            label={
              "visits" in place
                ? `See your ${countOf(place.visits.length, "visit")}`
                : "See this place"
            }
            tone="card"
            height={50}
            style={styles.action}
            onPress={() => router.push({ pathname: "/place/[id]", params: { id: place.id } })}
          />
        ) : (
          <>
            <Button
              label="Log"
              accessibilityLabel="Log a visit here"
              icon={Plus}
              height={50}
              style={styles.action}
              onPress={() =>
                router.push({ pathname: "/log", params: { overtureId: place.overtureId } })
              }
            />
            <Button
              label="Want to try"
              icon={Bookmark}
              iconColour={colours.highlightIcon}
              tone="card"
              height={50}
              style={styles.action}
              onPress={() =>
                router.push({ pathname: "/want", params: { overtureId: place.overtureId } })
              }
            />
          </>
        )}
        <PlanVisit
          place={place}
          start={"id" in place ? { placeId: place.id } : { overtureId: place.overtureId }}
          isShort={!("id" in place)}
          height={50}
          style={styles.action}
        />
      </View>
      <PlaceLinks place={place} hasMaps />
    </>
  );
}

const styles = StyleSheet.create({
  // Edge to edge, and in more rows when the text is large.
  actions: { alignSelf: "stretch", flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { flexGrow: 1, borderRadius: 14, paddingHorizontal: 11 },
});
