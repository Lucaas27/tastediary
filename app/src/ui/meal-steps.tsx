import type { ComponentRef, Ref } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { onPicture, useTheme } from "../theme";
import { Text } from "./text";

/** How far someone is through several meals. `at` starts at 0. */
export function MealBar({
  at,
  of,
  isOverPicture = false,
  ref,
}: {
  at: number;
  of: number;
  isOverPicture?: boolean;
  ref?: Ref<ComponentRef<typeof View>>;
}) {
  const { colours } = useTheme();
  return (
    <View
      ref={ref}
      accessible
      accessibilityLabel={`Meal ${at + 1} of ${of}`}
      style={[styles.bar, { gap: of > 12 ? 2 : 5 }]}
    >
      {Array.from({ length: of }, (_, step) => (
        <View
          key={step}
          style={[
            styles.step,
            {
              backgroundColor: isOverPicture
                ? onPicture.ink
                : step <= at
                  ? colours.accent
                  : colours.saucer,
              opacity: isOverPicture && step > at ? 0.4 : 1,
            },
          ]}
        />
      ))}
    </View>
  );
}

export function SkipMeal({
  isOverPicture = false,
  onSkip,
}: {
  isOverPicture?: boolean;
  onSkip: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Skip this meal"
      onPress={onSkip}
      style={({ pressed }) => [
        styles.skip,
        // Without a button behind it, the word ends where everything below it does.
        isOverPicture
          ? { backgroundColor: onPicture.button, paddingHorizontal: 14 }
          : { alignItems: "flex-end" },
        { opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text
        weight={600}
        colour={isOverPicture ? onPicture.ink : colours.accent}
        maxFontSizeMultiplier={1.4}
      >
        Skip
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 1, height: 44, flexDirection: "row", alignItems: "center" },
  step: { flex: 1, height: 4, borderRadius: 2 },
  skip: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
