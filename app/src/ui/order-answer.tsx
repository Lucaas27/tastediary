import { Heart, X } from "lucide-react-native";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openPage } from "../link";
import type { NoOrder } from "../order";
import { basisLine, leftOutLine } from "../order-reasons";
import {
  answerWords,
  checkWords,
  eachTimeWords,
  firstWords,
  orderTitle,
  problemBack,
  problemWords,
  scanWords,
  wayWords,
} from "../order-words";
import { toPounds } from "../places";
import { serverAddress } from "../server";
import { onPicture, useTheme } from "../theme";
import { Button } from "./button";
import type { MenuScan } from "./menu-photo";
import { LinkButton, OrderPage } from "./order-page";
import { TextButton } from "./place-search";
import { PictureButton } from "./rim";
import { Sheet } from "./sheet";
import { SmallPrint } from "./taste-steps";
import { Text } from "./text";
import { Tick } from "./tick";
import { Answers } from "./voice-parts";

/** What someone reads before anything of theirs is sent. */
export function TurnOnOrder({ onYes, onClose }: { onYes: () => void; onClose: () => void }) {
  return (
    <>
      <OrderPage title={orderTitle} onClose={onClose} />
      <Sheet
        title={orderTitle}
        onClose={onClose}
        footer={<Answers yes={firstWords.yes} no={firstWords.no} onYes={onYes} onNo={onClose} />}
      >
        {[firstWords.menu, firstWords.never].map((text) => (
          <Text key={text} style={{ lineHeight: 24 }}>
            {text}
          </Text>
        ))}
        <View style={{ alignSelf: "flex-start" }}>
          <TextButton
            label={firstWords.privacy}
            onPress={() => void openPage(`${serverAddress}/privacy`)}
          />
        </View>
      </Sheet>
    </>
  );
}

/** The menu, while dishes are chosen from it. */
export function Finding({ scan, onClose }: { scan: MenuScan; onClose: () => void }) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <View style={{ flex: 1 }}>
        <Image
          accessible
          accessibilityLabel="Your photo of the menu"
          source={{ uri: scan.uri }}
          resizeMode="contain"
          style={{ flex: 1 }}
        />
        <View style={styles.close}>
          <PictureButton label="Close" onPress={onClose}>
            <X size={22} color={onPicture.ink} />
          </PictureButton>
        </View>
      </View>
      <View
        style={[
          styles.panel,
          { backgroundColor: colours.background, paddingBottom: Math.max(insets.bottom, 20) },
        ]}
      >
        <Text accessibilityRole="header" weight={600} size={22}>
          {scanWords.finding}
        </Text>
        <Text size={15} colour={colours.muted}>
          {scanWords.about}
        </Text>
        <Button label={scanWords.suggest} tone="card" disabled style={{ borderRadius: 18 }} />
      </View>
    </View>
  );
}

export type Dish = { name: string; pence?: number; text: string; isLoved: boolean };
export type Result = {
  /** How many visits it rests on. */
  visits: number;
  picks: Dish[];
  skip: { name: string; text: string }[];
  /** For each dish that was left out, what they never eat that may be in it. */
  leftOut: string[];
};

export function OrderThis({
  place,
  result: { visits, picks, skip, leftOut },
  ticked,
  isBusy,
  onTick,
  onHaving,
  onElse,
  onClose,
}: {
  /** Undefined when we don't know where they are. */
  place?: string;
  result: Result;
  ticked: string[];
  isBusy: boolean;
  onTick: (name: string) => void;
  onHaving: () => void;
  onElse: () => void;
  onClose: () => void;
}) {
  const { colours, isDark } = useTheme();
  const left = leftOutLine(leftOut);
  return (
    <OrderPage
      title={answerWords.title}
      about={basisLine(place, visits)}
      onClose={onClose}
      footer={
        <>
          <Button
            label={answerWords.having}
            disabled={ticked.length === 0}
            onPress={onHaving}
            style={{ borderRadius: 18 }}
          />
          <LinkButton
            label={isBusy ? scanWords.finding : answerWords.else}
            disabled={isBusy}
            onPress={onElse}
          />
        </>
      }
    >
      <View style={{ gap: 10 }}>
        {picks.map(({ name, pence, text, isLoved }) => {
          const isTicked = ticked.includes(name);
          return (
            <Pressable
              key={name}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isTicked }}
              accessibilityLabel={[name, pence !== undefined && toPounds(pence), text]
                .filter(Boolean)
                .join(", ")}
              onPress={() => onTick(name)}
              style={({ pressed }) => [
                styles.dish,
                { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.name}>
                  <Text weight={600} size={18} style={{ flexShrink: 1 }}>
                    {name}
                  </Text>
                  {pence === undefined ? null : (
                    <Text colour={colours.muted}>{toPounds(pence)}</Text>
                  )}
                </View>
                <View style={styles.reason}>
                  {isLoved ? (
                    <Heart size={16} color={colours.highlight} style={{ marginTop: 3 }} />
                  ) : null}
                  <Text style={{ flex: 1, lineHeight: 22 }}>{text}</Text>
                </View>
              </View>
              <Tick checked={isTicked} />
            </Pressable>
          );
        })}
      </View>
      {skip.length > 0 ? (
        <View style={[styles.skip, { borderColor: colours.saucer }]}>
          {/* Too faint to read on white. */}
          <Text
            accessibilityRole="header"
            weight={600}
            colour={isDark ? colours.highlight : colours.ink}
          >
            {answerWords.skip}
          </Text>
          {skip.map(({ name, text }) => (
            <View key={name} style={{ gap: 2 }}>
              <Text weight={600}>{name}</Text>
              <Text size={15} colour={colours.muted}>
                {text}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {left ? <SmallPrint text={left} /> : null}
      <SmallPrint text={checkWords.allergy} />
    </OrderPage>
  );
}

/** Why there are no dishes, and the way on from there. */
export function NoDishes({
  problem,
  isBusy,
  onAgain,
  onTaste,
  onScan,
  onSignIn,
  onBack,
  onClose,
}: {
  /** Undefined once it is solved, such as by signing in. */
  problem?: NoOrder;
  isBusy: boolean;
  onAgain: () => void;
  onTaste: () => void;
  onScan: () => void;
  onSignIn: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const words = problem && problemWords[problem];
  const way = words?.way ?? "again";
  const go = { again: onAgain, taste: onTaste, scan: onScan, "sign-in": onSignIn }[way];
  return (
    <OrderPage
      title={words?.title ?? orderTitle}
      onClose={onClose}
      footer={
        <>
          <Button
            label={isBusy ? scanWords.finding : words ? wayWords[way] : eachTimeWords.carryOn}
            disabled={isBusy}
            onPress={go}
            style={{ borderRadius: 18 }}
          />
          <LinkButton label={problemBack} disabled={isBusy} onPress={onBack} />
        </>
      }
    >
      {words ? (
        <Text accessibilityRole="alert" size={17} style={{ lineHeight: 24 }}>
          {words.text}
        </Text>
      ) : null}
    </OrderPage>
  );
}

const styles = StyleSheet.create({
  close: { position: "absolute", top: 16, left: 16 },
  panel: {
    marginTop: -24,
    paddingTop: 22,
    paddingHorizontal: 20,
    gap: 14,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  dish: {
    borderRadius: 22,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  name: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 10 },
  reason: { flexDirection: "row", alignItems: "flex-start", gap: 7 },
  skip: { borderTopWidth: 1, paddingTop: 14, gap: 10 },
});
