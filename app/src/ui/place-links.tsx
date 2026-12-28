import { BookOpenText, Globe, Phone } from "lucide-react-native";
import { useMemo } from "react";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import { callNumber, openApp, openPage } from "../link";
import { type PlaceLink, placeLinks } from "../place-links";
import type { PlaceInfo } from "../places";
import { useHeard } from "../shared-links";
import { useTheme } from "../theme";
import { useArrivals } from "../uk-places";
import { growth, Text } from "./text";

const labelSize = 14;
const gap = 8;
/** Room for "Instagram", so that four fit beside each other on the smallest iPhone. */
const narrowest = 76;
/** What the page leaves free on both sides together. */
const margins = 40;

/** All in one row, or in twos where the text is too large for that. */
function rowsOf(links: PlaceLink[], width: number, fontScale: number) {
  const each = narrowest * Math.max(1, Math.min(fontScale, growth(labelSize)));
  const fits = links.length * (each + gap) - gap <= width - margins;
  return fits ? [links] : [links.slice(0, 2), links.slice(2)].filter((row) => row.length > 0);
}

/** Opens a place's menu and website over the app, and its phone and social page outside it. Nothing at all without any. */
export function PlaceLinks({
  place,
  isShort = false,
  style,
}: {
  place: PlaceInfo;
  /** For under a map, where there is less room. */
  isShort?: boolean;
  /** Room around the row, which goes too when there is nothing to show. */
  style?: StyleProp<ViewStyle>;
}) {
  const { colours } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  // A search or a map may bring the place's square to the phone while this shows, and the server its links.
  const arrivals = useArrivals();
  const heard = useHeard();
  const { overtureId, position } = place;
  const longitude = position?.longitude;
  const latitude = position?.latitude;
  // A map makes the same place again each time it moves, and reading a city's square takes a moment.
  const links = useMemo(
    () =>
      arrivals >= 0 && heard >= 0 && longitude !== undefined && latitude !== undefined
        ? placeLinks({ overtureId, position: { longitude, latitude } })
        : [],
    [arrivals, heard, overtureId, longitude, latitude],
  );
  if (links.length === 0) return null;
  return (
    <View testID="place-links" style={[{ alignSelf: "stretch", gap }, style]}>
      {rowsOf(links, width, fontScale).map((row) => (
        <View key={row[0]!.name} style={styles.row}>
          {row.map((link) => (
            <Pressable
              key={link.name}
              accessibilityRole="link"
              accessibilityLabel={`${link.name}, ${whereTo[link.name]}`}
              onPress={() => void open(link)}
              style={({ pressed }) => [
                styles.button,
                isShort && styles.short,
                { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Icon name={link.name} colour={colours.accent} />
              <Text weight={600} size={labelSize} numberOfLines={1}>
                {link.name}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const whereTo: Record<PlaceLink["name"], string> = {
  Menu: "opens over the app",
  Website: "opens over the app",
  Call: "leaves the app for your phone",
  Instagram: "leaves the app for Instagram",
  Facebook: "leaves the app for Facebook",
};

/**
 * Pages open in the iPhone's own page over the app, which shows the site's name and tells us nothing about
 * them. The others open where someone can call, or is signed in.
 */
const open = ({ name, to }: PlaceLink) => {
  if (name === "Call") return callNumber(to);
  return name === "Menu" || name === "Website" ? openPage(to) : openApp(to, name);
};

const icons = { Menu: BookOpenText, Website: Globe, Call: Phone };
/** Drawn like the others. The icon library has none of other companies. */
const drawn = {
  Instagram:
    "M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zM16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37zM17.5 6.5h.01",
  Facebook: "M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z",
};

function Icon({ name, colour }: { name: PlaceLink["name"]; colour: string }) {
  if (name === "Instagram" || name === "Facebook") {
    return (
      <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
        <Path
          d={drawn[name]}
          stroke={colour}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  const Known = icons[name];
  return <Known size={21} color={colour} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap },
  button: {
    flex: 1,
    minHeight: 68,
    paddingVertical: 10,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  short: { minHeight: 52, paddingVertical: 6, borderRadius: 16, gap: 3 },
});
