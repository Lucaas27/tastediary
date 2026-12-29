import { type ReactNode, useRef, useState } from "react";
import { type GestureResponderEvent, Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme";

export type MovableRow = { key: string; label: string; onPress: () => void; inside: ReactNode };
/** `y` is where the finger began, and `dy` how far it is from there. */
type Lifted = { from: number; to: number; y: number; dy: number; heights: number[] };

/** Where a row held this far from its own place lands, over rows of these heights. */
export function landsAt(heights: number[], from: number, dy: number) {
  let to = from;
  let left = Math.abs(dy);
  const step = dy < 0 ? -1 : 1;
  while (heights[to + step] !== undefined && left > heights[to + step]! / 2) {
    left -= heights[to + step]!;
    to += step;
  }
  return to;
}

/**
 * Rows in an order that someone can change: hold one, and move it. With VoiceOver, each has "Move up" and
 * "Move down". `onHeld` says when the page around it must stay still.
 */
export function MovableRows({
  rows,
  canMove = true,
  onMove,
  onHeld,
}: {
  rows: MovableRow[];
  canMove?: boolean;
  onMove: (key: string, to: number) => void;
  onHeld: (isHeld: boolean) => void;
}) {
  const { colours } = useTheme();
  const [lifted, setLifted] = useState<Lifted>();
  const heights = useRef(new Map<string, number>());
  // The finger moves faster than the screen is drawn again, so this has the latest.
  const now = useRef<Lifted>(undefined);
  const isMoving = useRef(false);
  const hold = (next?: Lifted) => {
    now.current = next;
    setLifted(next);
  };
  const lift = (from: number, { nativeEvent }: GestureResponderEvent) => {
    onHeld(true);
    const all = rows.map(({ key }) => heights.current.get(key) ?? 0);
    hold({ from, to: from, y: nativeEvent.pageY, dy: 0, heights: all });
  };
  const move = ({ nativeEvent }: GestureResponderEvent) => {
    const last = now.current;
    if (!last) return;
    const dy = nativeEvent.pageY - last.y;
    hold({ ...last, dy, to: landsAt(last.heights, last.from, dy) });
  };
  const drop = () => {
    const last = now.current;
    isMoving.current = false;
    if (!last) return;
    hold(undefined);
    onHeld(false);
    if (last.to !== last.from) onMove(rows[last.from]!.key, last.to);
  };
  const shiftOf = (index: number) => {
    if (!lifted) return 0;
    const { from, to, dy } = lifted;
    if (index === from) return dy;
    const height = lifted.heights[from] ?? 0;
    if (index > from && index <= to) return -height;
    return index < from && index >= to ? height : 0;
  };
  return (
    <View
      testID="movable rows"
      // Takes the finger over from the row once that is held.
      onMoveShouldSetResponderCapture={() => now.current !== undefined}
      onResponderGrant={() => {
        isMoving.current = true;
      }}
      onResponderMove={move}
      onResponderTerminationRequest={() => false}
      onResponderRelease={drop}
      onResponderTerminate={drop}
    >
      {rows.map(({ key, label, onPress, inside }, index) => {
        const isHeld = lifted?.from === index;
        return (
          <View
            key={key}
            onLayout={({ nativeEvent }) => heights.current.set(key, nativeEvent.layout.height)}
            style={{ transform: [{ translateY: shiftOf(index) }], zIndex: isHeld ? 1 : 0 }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint={canMove ? "Hold to move it" : undefined}
              accessibilityActions={[
                ...(canMove && index > 0 ? [{ name: "up", label: "Move up" }] : []),
                ...(canMove && index < rows.length - 1
                  ? [{ name: "down", label: "Move down" }]
                  : []),
              ]}
              onAccessibilityAction={({ nativeEvent }) =>
                onMove(key, index + (nativeEvent.actionName === "up" ? -1 : 1))
              }
              delayLongPress={300}
              onPress={onPress}
              onLongPress={canMove ? (event) => lift(index, event) : undefined}
              // The finger went up without moving. Once it moves, this comes from the rows taking over.
              onPressOut={() => {
                if (!isMoving.current) drop();
              }}
              style={({ pressed }) => [
                styles.row,
                isHeld && [styles.held, { backgroundColor: colours.card }],
                { opacity: pressed && !isHeld ? 0.8 : 1 },
              ]}
            >
              {inside}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    // Room around it once it is held, in line with the page while it isn't.
    marginHorizontal: -10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  held: { borderRadius: 18 },
});
