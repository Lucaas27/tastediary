import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/** How many dishes a visit starts with, yours or someone else's. */
export const mostDishes = 4;

/**
 * The first few dishes, or whatever else `what` says, and a button that shows the rest in the same place. It is never for just one
 * more, which would take no more room than the button.
 */
export function useFew<T>(dishes: T[], most: number, what = "dishes") {
  const [isOpen, setIsOpen] = useState(false);
  const hidden = dishes.length - most;
  if (hidden < 2) return { shown: dishes, more: null };
  return {
    shown: isOpen ? dishes : dishes.slice(0, most),
    more: (
      <ShowMore what={what} hidden={hidden} isOpen={isOpen} onPress={() => setIsOpen(!isOpen)} />
    ),
  };
}

function ShowMore({
  what,
  hidden,
  isOpen,
  onPress,
}: {
  what: string;
  hidden: number;
  isOpen: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isOpen ? "Show less" : `${hidden} more ${what}`}
      accessibilityState={{ expanded: isOpen }}
      onPress={onPress}
      style={styles.more}
    >
      <Text weight={600} colour={colours.accent}>
        {isOpen ? "Show less" : `+${hidden} more`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  more: { minHeight: 44, minWidth: 44, justifyContent: "center" },
});
