import type { CameraRef } from "@maplibre/maplibre-react-native";
import { Search, X } from "lucide-react-native";
import { useRef, useState } from "react";
import { Modal, ScrollView, StatusBar, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import type { Area } from "../areas";
import {
  type Kind,
  kindWords,
  type Place,
  type PlaceInfo,
  samePlace,
  usePlaces,
  useWants,
  type Want,
} from "../places";
import type { Position } from "../squares";
import { useTheme } from "../theme";
import type { Bounds, UkPlace } from "../uk-places";
import { MapCredit } from "./base-map";
import { Button, RoundButton } from "./button";
import { Credits } from "./credits";
import { KindFilter } from "./kind-filter";
import { MapSearch } from "./map-search";
import { moveTime } from "./motion";
import { type Around, useOthers } from "./others-around";
import { PlaceLinks } from "./place-links";
import { hasPosition, isWithin, type Pinned, PlacesMap } from "./places-map";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";
import { WantMark } from "./want-mark";

type Props = {
  start: Position;
  /** Someone wants the list of places around here. */
  onArea: (position: Position) => void;
  /** Someone picked the place itself. `saved` is set when it's already on a list. */
  onPlace: (place: PlaceInfo, saved?: Place | Want) => void;
  onClose: () => void;
};

/** Pick a place on the map, or a part of the map to look for one in. */
export function AreaPicker(props: Props) {
  return (
    <Modal animationType="slide" onRequestClose={props.onClose}>
      <SafeAreaProvider>
        <Picker {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

const padding = { top: 116, right: 40, bottom: 60, left: 40 };

function Picker({ start, onArea, onPlace, onClose }: Props) {
  const centre = useRef(start);
  const camera = useRef<CameraRef>(null);
  const [bounds, setBounds] = useState<Bounds>();
  const [tapped, setTapped] = useState<Pinned | UkPlace>();
  /** From the first tap or search on, the map no longer moves to you by itself. */
  const [isInUse, setIsInUse] = useState(false);
  /** The middle of the map when the search was opened. It is closed without one. */
  const [searchNear, setSearchNear] = useState<Position>();
  /** The postcode searched for, until the next search. */
  const [found, setFound] = useState<Area>();
  const [kind, setKind] = useState<Kind>();
  const [failed, setFailed] = useState(false);
  const [showCredits, setShowCredits] = useState(false);
  const { colours, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const saved = [...usePlaces(), ...useWants()];
  const pinned = saved.filter(hasPosition).filter((place) => !kind || place.kind === kind);
  const around = useOthers(bounds, kind);
  const others = around.places.filter((other) => !saved.some((mine) => samePlace(mine, other)));
  const chosen = failed ? undefined : tapped;

  const goTo = ({ longitude, latitude }: Position, zoom: number) => {
    setIsInUse(true);
    centre.current = { longitude, latitude };
    const isNear = bounds && isWithin({ position: { longitude, latitude } }, bounds);
    // Sliding across the country would only load maps that nobody looks at.
    const duration = isNear ? moveTime() : 0;
    camera.current?.easeTo({ center: [longitude, latitude], zoom, duration });
  };
  const pick = (place: Place | Want | UkPlace) => {
    if ("id" in place) return onPlace(place, place);
    const { metresAway: _, ...real } = place;
    onPlace(
      real,
      saved.find((mine) => samePlace(mine, real)),
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {/* The screen under this one has light words there, which can't be read on a light page. */}
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text accessibilityRole="header" weight={700} size={24}>
            Find it on the map
          </Text>
          {/* With large text, a small iPhone needs this room for the chosen place. */}
          {chosen && fontScale > 1.5 ? null : (
            <Text accessibilityLiveRegion="polite" size={15} colour={colours.muted}>
              {failed
                ? "You can still search the list."
                : hint(around.state, others.length > 0, kind)}
            </Text>
          )}
        </View>
        <RoundButton label="Close the map" icon={X} onPress={onClose} />
      </View>
      {/* Never lower than its own buttons, which would cover the chosen place. */}
      <View style={{ flex: 1, minHeight: 170 }}>
        <PlacesMap
          places={pinned}
          inView={bounds ? pinned.filter((place) => isWithin(place, bounds)) : pinned}
          others={others}
          chosen={chosen}
          onChoose={(place) => {
            setTapped(place);
            setIsInUse(true);
          }}
          startAtYou={!isInUse}
          startAt={start}
          padding={padding}
          found={found}
          onMove={({ nativeEvent }) => {
            const [longitude, latitude] = nativeEvent.center;
            centre.current = { longitude, latitude };
          }}
          onSettle={setBounds}
          onFailed={setFailed}
          camera={camera}
        />
        {failed ? null : (
          <>
            <View style={styles.search}>
              <Button
                label="Town, postcode or place"
                icon={Search}
                tone="float"
                height={44}
                maxFontSizeMultiplier={1.1}
                onPress={() => setSearchNear(centre.current)}
              />
            </View>
            <KindFilter
              kind={kind}
              onKind={(next) => {
                setKind(next);
                if (next && tapped?.kind !== next) setTapped(undefined);
              }}
              top={64}
            />
          </>
        )}
        <MapCredit bottom={12} onPress={() => setShowCredits(true)} />
      </View>
      <View style={[styles.foot, { paddingBottom: insets.bottom + 8 }]}>
        {chosen ? (
          <>
            {/* Scrolls when the text is large, so that the map and both buttons keep their room. */}
            <ScrollView
              key={"id" in chosen ? chosen.id : chosen.overtureId}
              style={{ flexGrow: 0, flexShrink: 1, maxHeight: height * 0.3 }}
              contentContainerStyle={{ gap: 12 }}
            >
              <View accessibilityLiveRegion="polite" style={styles.chosen}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text weight={600} size={20}>
                    {chosen.name}
                  </Text>
                  <Text size={15} colour={colours.muted}>
                    {[chosen.kind, chosen.address].filter(Boolean).join(", ")}
                  </Text>
                </View>
                {!("id" in chosen) ? null : "score" in chosen ? (
                  <ScoreCup score={chosen.score} size={44} />
                ) : (
                  <WantMark size={40} />
                )}
              </View>
              <PlaceLinks place={chosen} isShort />
            </ScrollView>
            <Button label="Choose this place" onPress={() => pick(chosen)} />
          </>
        ) : null}
        <Button
          label={failed ? "The map couldn’t load" : "Look for places here"}
          tone={chosen ? "card" : "ink"}
          disabled={failed}
          onPress={() => onArea(centre.current)}
        />
      </View>
      {searchNear ? (
        <MapSearch
          near={searchNear}
          onArea={(area) => {
            setSearchNear(undefined);
            setTapped(undefined);
            setFound(area.isExact ? area : undefined);
            goTo(area.position, area.zoom);
          }}
          onPlace={(place) => {
            setSearchNear(undefined);
            setFound(undefined);
            // One of yours without a pin can't be shown first.
            if (!place.position) return pick(place);
            if (kind && place.kind !== kind) setKind(undefined);
            setTapped(place as Pinned | UkPlace);
            goTo(place.position, 15);
          }}
          onClose={() => setSearchNear(undefined)}
        />
      ) : null}
      {showCredits ? (
        <Modal
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setShowCredits(false)}
        >
          <Credits onClose={() => setShowCredits(false)} />
        </Modal>
      ) : null}
    </View>
  );
}

/** What to do, or why there may be nothing to tap yet. */
function hint(around: Around, hasOthers: boolean, kind: Kind | undefined) {
  const words = kind ? kindWords[kind] : "places";
  if (around === "far") return `Zoom in to see ${words} around here.`;
  if (hasOthers) return "Tap a place, or move the map.";
  return {
    looking: `Looking for ${words}…`,
    missing: `Couldn’t load all the ${words} here.`,
    ready: `No ${words} here. Try moving the map.`,
  }[around];
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingBottom: 14 },
  search: { position: "absolute", top: 12, left: 16 },
  foot: { flexShrink: 1, paddingHorizontal: 20, paddingTop: 14, gap: 12 },
  chosen: { flexDirection: "row", alignItems: "center", gap: 14 },
});
