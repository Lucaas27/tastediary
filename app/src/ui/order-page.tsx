import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { AboveKeyboard } from "./above-keyboard";
import { RoundButton } from "./button";
import { TextButton } from "./place-search";
import { Text } from "./text";

/** One step of "What should I order?", with its buttons at the foot. */
export function OrderPage({
  title,
  about,
  skip,
  onClose,
  footer,
  panel,
  children,
}: {
  title: string;
  about?: string;
  /** Instead of the cross, when closing goes on to the next step. */
  skip?: string;
  onClose: () => void;
  footer?: ReactNode;
  /** Takes the place of the footer, such as while it listens. */
  panel?: ReactNode;
  children?: ReactNode;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <AboveKeyboard>
      <ScrollView
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 20,
          // On iPhone the screen is a card that already starts below the status bar.
          paddingTop: Platform.OS === "ios" ? 20 : insets.top + 12,
          gap: 16,
        }}
      >
        <View style={styles.top}>
          <Text accessibilityRole="header" weight={600} size={28} style={{ flex: 1 }}>
            {title}
          </Text>
          {skip ? (
            <TextButton label={skip} onPress={onClose} />
          ) : (
            <RoundButton label="Close" icon={X} onPress={onClose} />
          )}
        </View>
        {about ? (
          <Text colour={colours.muted} style={{ marginTop: -10, lineHeight: 22 }}>
            {about}
          </Text>
        ) : null}
        {children}
      </ScrollView>
      {panel ??
        (footer ? (
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 18) }]}>
            {footer}
          </View>
        ) : null)}
    </AboveKeyboard>
  );
}

/** The second choice below a button. */
export function LinkButton({
  label,
  disabled = false,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.link, { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}
    >
      <Text weight={600} colour={colours.accent} style={{ textAlign: "center" }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A food to tap. In colour once it is chosen. */
export function FoodChip({
  label,
  isChosen,
  disabled = false,
  onPress,
}: {
  label: string;
  isChosen: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isChosen, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: isChosen ? colours.accent : colours.card,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text weight={isChosen ? 600 : 500} colour={isChosen ? colours.onAccent : colours.ink}>
        {label}
      </Text>
    </Pressable>
  );
}

export const chipRow = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const;

const styles = StyleSheet.create({
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
  footer: { paddingHorizontal: 20, paddingTop: 10, gap: 4 },
  link: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  chip: {
    minHeight: 44,
    maxWidth: "100%",
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 15,
    justifyContent: "center",
  },
});
