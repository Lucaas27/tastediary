import { usePathname } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { closeSaved, type Saved, useSaved } from "../after-saving";
import { drawings, drawingSize } from "../drawings";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Drawing } from "./drawing";
import { mayMove } from "./motion";
import { Photo } from "./photo";
import { Rim, saucer } from "./rim";
import { FillingCup } from "./score-cup";
import { dimmed, holdQuestions } from "./sheet";
import { Text } from "./text";

/** How long the form takes to slide away, in milliseconds. */
const formCloses = 500;

/** Where the rim meets the edges of the card, and how large the cup on it is. */
const rimHeight = 178;
const cupSize = 104;

/**
 * Comes up after a new visit is saved, over whichever screen the form returns to. It is a layer above
 * the screens and not a `Sheet`, because an iPhone won't open one while the form is still closing.
 */
export function SavedCard() {
  const saved = useSaved();
  useEffect(() => closeSaved, []);
  return saved ? <OnceFormHasGone key={saved.id} saved={saved} /> : null;
}

function OnceFormHasGone({ saved }: { saved: Saved }) {
  const [hasGone, setHasGone] = useState(false);
  useEffect(holdQuestions, []);
  useEffect(() => {
    const timer = setTimeout(() => setHasGone(true), formCloses);
    return () => clearTimeout(timer);
  }, []);
  return hasGone ? <Card saved={saved} /> : null;
}

function Card({ saved }: { saved: Saved }) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const words = useRef<ComponentRef<typeof View>>(null);
  const [up] = useState(() => new Animated.Value(mayMove() ? 0 : 1));
  const [full] = useState(() => new Animated.Value(mayMove() ? 0 : 1));
  const [told] = useState(() => new Animated.Value(mayMove() ? 0 : 1));

  useEffect(() => {
    const to = (
      value: Animated.Value,
      duration: number,
      delay: number,
      easing: (at: number) => number,
    ) =>
      Animated.timing(value, {
        toValue: 1,
        duration,
        delay,
        easing,
        useNativeDriver: true,
        isInteraction: false,
      });
    // It slides up, the cup fills, and then the words come.
    const run = Animated.parallel([
      to(up, 380, 0, Easing.bezier(0.2, 0.8, 0.2, 1)),
      to(full, 900, 350, Easing.out(Easing.ease)),
      to(told, 350, 1050, Easing.ease),
    ]);
    if (mayMove()) run.start();
    // VoiceOver would stay on the screen behind.
    const timer = setTimeout(
      () => words.current && AccessibilityInfo.sendAccessibilityEvent(words.current, "focus"),
      mayMove() ? 400 : 50,
    );
    return () => {
      run.stop();
      clearTimeout(timer);
    };
  }, [up, full, told]);

  const isClosing = useRef(false);
  const close = useCallback(() => {
    if (isClosing.current) return;
    isClosing.current = true;
    if (!mayMove()) return closeSaved();
    Animated.timing(up, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.ease),
      useNativeDriver: true,
      isInteraction: false,
    }).start(closeSaved);
  }, [up]);

  // A notification or a link can open a screen while this is up.
  const pathname = usePathname();
  const under = useRef(pathname);
  useEffect(() => {
    if (under.current !== pathname) closeSaved();
  }, [pathname]);

  const { score, kind, place, dish, photo } = saved;
  const { bottom } = saucer(width, rimHeight);
  const drawing = { width: 250, height: (250 * drawingSize.height) / drawingSize.width };
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: dimmed, opacity: up }]}>
        {/* VoiceOver has Done, and the two-finger Z. */}
        <Pressable testID="outside" accessible={false} onPress={close} style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={close}
        style={[
          styles.card,
          {
            backgroundColor: colours.background,
            maxHeight: height - insets.top - 24,
            paddingBottom: Math.max(insets.bottom, 20),
            transform: [
              { translateY: up.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) },
            ],
          },
        ]}
      >
        {/* Only scrolls when large text needs more than the screen. */}
        <ScrollView bounces={false} style={{ flexGrow: 0, flexShrink: 1 }}>
          <View
            ref={words}
            accessible
            accessibilityLabel={[
              `${score} out of 10`,
              saved.words,
              [place, dish].filter(Boolean).join(", "),
            ].join(". ")}
          >
            <Rim
              height={rimHeight}
              picture={
                photo ? (
                  <Photo name={photo} kind={kind} style={{ width, height: bottom }} />
                ) : (
                  <View style={{ flex: 1, backgroundColor: drawings[kind].ground }}>
                    <Drawing kind={kind} style={[drawing, styles.drawing]} />
                  </View>
                )
              }
            />
            <View style={styles.cup}>
              <FillingCup score={score} size={cupSize} full={full} />
            </View>
            <Animated.View
              style={[
                styles.words,
                {
                  // Below the cup, which hangs lower than the rim.
                  marginTop: rimHeight - 30 + cupSize + 14 - (bottom + 2),
                  opacity: told,
                  transform: [
                    { translateY: told.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) },
                  ],
                },
              ]}
            >
              <Text weight={600} size={25} style={styles.centred}>
                {saved.words}
              </Text>
              <Text size={17} colour={colours.muted} style={styles.centred}>
                {[place, dish].filter(Boolean).join(" · ")}
              </Text>
            </Animated.View>
          </View>
        </ScrollView>
        <Button label="Done" onPress={close} height={54} style={styles.done} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  drawing: { alignSelf: "center", marginTop: 6 },
  cup: { position: "absolute", alignSelf: "center", top: rimHeight - 30 },
  words: { gap: 6, paddingHorizontal: 24 },
  centred: { textAlign: "center" },
  done: { marginTop: 24, marginHorizontal: 20, borderRadius: 16 },
});
