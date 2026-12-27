import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { RimWithSeat, Saucers, StatusBarOverPicture } from "./rim";
import { Text } from "./text";

/** A whole screen that says one thing, with what to do about it at the foot. */
export function MessagePage({
  title,
  text,
  more,
  problem,
  seat,
  no,
  children,
}: {
  title: string;
  text?: string;
  /** Between the words and the answers, which then stay in sight however much there is to read. */
  more?: ReactNode;
  problem?: string;
  seat?: ReactNode;
  no?: { label: string; onPress: () => void };
  children?: ReactNode;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 16);
  const answers = (
    <View style={[styles.answers, more ? styles.pinned : styles.atFoot]}>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {children}
      {no ? (
        <Pressable accessibilityRole="button" onPress={no.onPress} style={styles.no}>
          <Text weight={600} size={17}>
            {no.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={false} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: more ? 20 : bottom }}
      >
        <RimWithSeat height={insets.top + (more ? 84 : 230)} picture={<Saucers />} seat={seat} />
        <View accessibilityLiveRegion="polite" style={{ gap: 10, paddingHorizontal: 20 }}>
          <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 35 }}>
            {title}
          </Text>
          {text ? (
            <Text colour={colours.muted} style={styles.words}>
              {text}
            </Text>
          ) : null}
        </View>
        {more}
        {more ? null : answers}
      </ScrollView>
      {more ? (
        <View style={{ paddingBottom: bottom, borderTopWidth: 1, borderTopColor: colours.card }}>
          {answers}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  words: { lineHeight: 24 },
  answers: { gap: 10, paddingHorizontal: 20 },
  atFoot: { flex: 1, justifyContent: "flex-end", paddingTop: 32 },
  pinned: { paddingTop: 14 },
  no: { minHeight: 52, alignItems: "center", justifyContent: "center" },
});
