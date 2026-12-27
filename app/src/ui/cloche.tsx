import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";
import { SvgXml } from "react-native-svg";
import type { Kind } from "../places";
import { KindPicture } from "./kind-picture";
import { mayMove } from "./motion";
import { Saucers } from "./rim";

// From the approved mockup: a dish with a lid, and its plate.
const svg = (inside: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="30 14 240 170">${inside}</svg>`;
const lid = svg(
  '<circle cx="150" cy="32" r="11" fill="#F0B45F"/><path d="M52 152a98 108 0 0 1 196 0z" fill="#F3F5FB"/><path d="M78 138a74 82 0 0 1 48-68" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/><path d="M212 152a98 108 0 0 0-44-106 98 108 0 0 1 80 106z" fill="#C9D0E2"/>',
);
const plate = svg(
  '<rect x="30" y="150" width="240" height="14" rx="7" fill="#F0B45F"/><path d="M84 164h132l-14 12H98z" fill="#C98A2B"/>',
);

/** Hides the dinner under a lid, which comes off once there is a kind of place to show. */
export function Cloche({ kind, top }: { kind?: Kind; top: number }) {
  const { width: screen } = useWindowDimensions();
  const width = Math.min(270, screen * 0.72);
  const [lift] = useState(() => new Animated.Value(0));
  const isOff = kind !== undefined;
  useEffect(() => {
    if (!isOff) return lift.setValue(0);
    if (!mayMove()) return lift.setValue(1);
    const run = Animated.timing(lift, {
      toValue: 1,
      duration: 900,
      easing: Easing.bezier(0.3, 0.9, 0.3, 1),
      useNativeDriver: true,
      isInteraction: false,
    });
    run.start();
    return () => run.stop();
  }, [lift, isOff]);

  const scale = width / 270;
  const to = (outputRange: number[] | string[]) =>
    lift.interpolate({ inputRange: [0, 1], outputRange: outputRange as number[] });
  return (
    <View
      testID={isOff ? "lid off" : "lid on"}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ flex: 1, overflow: "hidden" }}
    >
      <Saucers />
      {kind ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: lift }]}>
          <KindPicture kind={kind} top={top - 40} scale={1.1} />
        </Animated.View>
      ) : null}
      <Animated.View
        style={{
          position: "absolute",
          alignSelf: "center",
          top,
          width,
          height: (width * 170) / 240,
          // Gone by the time that the food is clear.
          opacity: lift.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] }),
        }}
      >
        <SvgXml xml={plate} width="100%" height="100%" style={StyleSheet.absoluteFill} />
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              transformOrigin: "90% 82%",
              transform: [
                { translateX: to([0, 45 * scale]) },
                { translateY: to([0, -190 * scale]) },
                { rotate: to(["0deg", "26deg"]) },
              ],
            },
          ]}
        >
          <SvgXml xml={lid} width="100%" height="100%" />
        </Animated.View>
      </Animated.View>
    </View>
  );
}
