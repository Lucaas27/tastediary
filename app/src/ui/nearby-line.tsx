import { useRouter } from "expo-router";
import { Bookmark, Utensils, X } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { forgetHaving, type Having } from "../having";
import type { Nearby } from "../nearby";
import { havingWords } from "../order-words";
import { today, type Want } from "../places";
import { distance } from "../search-area";
import { readSetting, saveSetting } from "../settings";
import { useTheme } from "../theme";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Says which places to try are a short walk away, and opens them. Hiding it lasts for the day. */
export function NearbyLine({ nearby }: { nearby: Nearby[] }) {
  const { colours } = useTheme();
  const router = useRouter();
  const [hiddenOn, setHiddenOn] = useState(() => readSetting("nearby-hidden"));
  const [isOpen, setIsOpen] = useState(false);
  const [first, ...others] = nearby;
  if (!first || hiddenOn === today()) return null;

  const show = ({ id }: Want) => {
    setIsOpen(false);
    router.push({ pathname: "/place/[id]", params: { id } });
  };
  const hide = () => {
    saveSetting("nearby-hidden", today());
    setHiddenOn(today());
  };
  return (
    <>
      <DiaryLine
        icon={<Bookmark size={20} color={colours.highlight} />}
        text={
          others.length > 0
            ? `${nearby.length} places you want to try are a short walk away`
            : `${first.want.name}, which you want to try, is a short walk away`
        }
        onPress={() => (others.length > 0 ? setIsOpen(true) : show(first.want))}
        hideLabel="Hide until tomorrow"
        onHide={hide}
      />
      {isOpen ? (
        <Sheet title="A short walk away" onClose={() => setIsOpen(false)}>
          {nearby.map(({ want, metres }) => (
            <Pressable
              key={want.id}
              accessibilityRole="button"
              onPress={() => show(want)}
              style={({ pressed }) => [
                styles.place,
                { borderColor: colours.saucer, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <Text weight={600} size={18}>
                  {want.name}
                </Text>
                <Text size={15} colour={colours.muted}>
                  {[want.kind, want.address].filter(Boolean).join(", ")}
                </Text>
              </View>
              <Text size={15} colour={colours.muted}>
                {distance(metres)}
              </Text>
            </Pressable>
          ))}
        </Sheet>
      ) : null}
    </>
  );
}

/** Asks how a meal was, once someone said what they were having. A tap opens the form, ready to rate. */
export function HavingLine({ having }: { having: Having }) {
  const { colours } = useTheme();
  const router = useRouter();
  return (
    <DiaryLine
      icon={<Utensils size={20} color={colours.accent} />}
      text={havingWords.ask(having.place.name)}
      onPress={() => router.push({ pathname: "/log", params: { having: "yes" } })}
      hideLabel={havingWords.hide}
      onHide={forgetHaving}
    />
  );
}

/** One line at the top of the diary's list, which can be hidden. */
function DiaryLine({
  icon,
  text,
  onPress,
  hideLabel,
  onHide,
}: {
  icon: ReactNode;
  text: string;
  onPress: () => void;
  hideLabel: string;
  onHide: () => void;
}) {
  const { colours } = useTheme();
  return (
    <View style={[styles.line, { backgroundColor: colours.card }]}>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.words, { opacity: pressed ? 0.8 : 1 }]}
      >
        {icon}
        <Text weight={500} size={16} style={{ flex: 1, lineHeight: 22 }}>
          {text}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={hideLabel}
        onPress={onHide}
        style={styles.hide}
      >
        <X size={18} color={colours.muted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    marginHorizontal: 20,
    marginTop: 14,
    marginBottom: 6,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
  },
  words: {
    flex: 1,
    minHeight: 52,
    paddingVertical: 10,
    paddingLeft: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  hide: { width: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  place: {
    minHeight: 64,
    paddingVertical: 12,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
});
