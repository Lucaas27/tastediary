import { Mic } from "lucide-react-native";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openPage } from "../link";
import { listener } from "../listening";
import { distance } from "../search-area";
import { serverAddress } from "../server";
import { useTheme } from "../theme";
import {
  accountWords,
  buttonWords,
  downloadWords,
  panelWords,
  personWords,
  placeWords,
  turnOnWords,
} from "../voice-words";
import { Button } from "./button";
import { mayMove } from "./motion";
import { Loading, TextButton } from "./place-search";
import { Sheet } from "./sheet";
import { Text } from "./text";
import type { Voice } from "./use-voice";

/** Whether the letters are too big for two buttons beside each other. Then each gets its own line. */
export const useIsBigText = () => useWindowDimensions().fontScale > 1.2;

/** Starts listening. On the form it is only a microphone, beside the button that saves. */
export function VoiceButton({ voice, isSmall = false }: { voice: Voice; isSmall?: boolean }) {
  const { colours } = useTheme();
  const isBigText = useIsBigText();
  if (!voice.isShown) return null;
  const { needsAccount } = voice;
  if (isSmall) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[buttonWords.more, needsAccount && buttonWords.needsAccount]
          .filter(Boolean)
          .join(", ")}
        onPress={voice.tap}
        style={({ pressed }) => [
          styles.small,
          { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Mic size={22} color={colours.accent} strokeWidth={2.2} />
      </Pressable>
    );
  }
  return (
    // On a line of its own, a share of the height would be no height at all.
    <View style={{ flex: isBigText ? undefined : 1, gap: 6 }}>
      <Button
        label={buttonWords.say}
        accessibilityLabel={
          needsAccount ? `${buttonWords.say}, ${buttonWords.needsAccount}` : undefined
        }
        icon={Mic}
        height={50}
        onPress={voice.tap}
        style={{ borderRadius: 14, paddingHorizontal: 4 }}
      />
      {needsAccount ? (
        <Text accessible={false} size={13} colour={colours.muted} style={{ textAlign: "center" }}>
          {buttonWords.needsAccount}
        </Text>
      ) : null}
    </View>
  );
}

/** Why the form isn't filled in, or what to do first. */
export function VoiceProblem({ voice: { problem } }: { voice: Voice }) {
  const { colours } = useTheme();
  return problem ? (
    <Text size={15} colour={colours.muted} style={{ marginBottom: 10 }}>
      {problem}
    </Text>
  ) : null;
}

/**
 * The foot of the place screen: the button, which stays while the list scrolls, or the panel.
 * `children` is another way to start, beside it.
 */
export function VoiceFoot({ voice, children }: { voice: Voice; children?: ReactNode }) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const isBigText = useIsBigText();
  if (voice.isOpen) return <VoicePanel voice={voice} />;
  if (!voice.isShown && !voice.problem && !children) return null;
  return (
    <View
      style={[
        styles.foot,
        { borderColor: colours.saucer, paddingBottom: Math.max(insets.bottom, 18) },
      ]}
    >
      <VoiceProblem voice={voice} />
      <View
        style={isBigText ? { gap: 10 } : { flexDirection: "row", alignItems: "flex-start", gap: 8 }}
      >
        {children}
        <VoiceButton voice={voice} />
      </View>
    </View>
  );
}

/** What the panel needs, for anything else that listens too. */
export type Listening = Pick<
  Voice,
  "step" | "words" | "title" | "pause" | "done" | "cancel" | "tryAgain"
>;

/** Slides up from the foot of the screen with the words, as they are spoken. */
export function VoicePanel({ voice }: { voice: Listening }) {
  const { colours, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const text = useRef<ScrollViewInstance>(null);
  const [slide] = useState(() => new Animated.Value(mayMove() ? 260 : 0));
  useEffect(() => {
    Animated.timing(slide, { toValue: 0, duration: 220, useNativeDriver: true }).start();
  }, [slide]);
  const { at } = voice.step;
  const isLive = at === "starting" || at === "listening";
  const isEmpty = at === "nothing" || at === "cannot-start";
  return (
    <>
      {isLive ? (
        // A tap anywhere else ends it too, so that nothing is chosen by accident.
        <Pressable
          testID="stop-listening"
          accessible={false}
          onPress={voice.pause}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <Animated.View
        // While the form is being filled in, someone can carry on typing.
        accessibilityViewIsModal={at !== "thinking"}
        onAccessibilityEscape={at === "thinking" ? undefined : voice.cancel}
        // Two fingers, tapped twice, anywhere.
        onMagicTap={isLive ? voice.done : undefined}
        style={[
          styles.panel,
          {
            backgroundColor: isDark ? colours.float : colours.card,
            paddingBottom: Math.max(insets.bottom, 18),
            transform: [{ translateY: slide }],
          },
        ]}
      >
        <View style={styles.top}>
          <Text accessibilityRole="header" weight={600} style={{ flex: 1 }}>
            {voice.title}
          </Text>
          {at === "thinking" ? null : (
            <TextButton label={panelWords.cancel} onPress={voice.cancel} />
          )}
        </View>
        {voice.words && !isEmpty ? (
          <ScrollView
            ref={text}
            onContentSizeChange={() => text.current?.scrollToEnd({ animated: false })}
            style={{ flexGrow: 0, maxHeight: height * 0.32 }}
          >
            <Text size={17} style={{ lineHeight: 24 }}>
              {voice.words}
            </Text>
          </ScrollView>
        ) : null}
        {isEmpty ? (
          <Button
            label={panelWords.tryAgain}
            height={50}
            onPress={voice.tryAgain}
            style={styles.done}
          />
        ) : (
          <Button
            label={panelWords.done}
            height={50}
            disabled={at === "thinking" || at === "starting"}
            onPress={voice.done}
            style={styles.done}
          />
        )}
      </Animated.View>
    </>
  );
}

/** Everything that voice asks before or after listening. */
export function VoiceSheets({ voice }: { voice: Voice }) {
  const { step, ask } = voice;
  if (step.at === "turn-on") {
    return <TurnOnSheet onYes={voice.turnOn} onClose={voice.close} />;
  }
  if (step.at === "account") {
    return (
      <Sheet
        title={accountWords.title}
        onClose={voice.close}
        footer={
          <Answers
            yes={accountWords.yes}
            no={accountWords.no}
            onYes={voice.signIn}
            onNo={voice.close}
          />
        }
      >
        {null}
      </Sheet>
    );
  }
  if (step.at === "download") {
    return <DownloadSheet onDone={voice.listen} onClose={voice.close} />;
  }
  if (step.at === "which-place") {
    return (
      <Sheet
        title={placeWords.title}
        about={voice.problem}
        onClose={voice.lookFurther}
        footer={
          <Button
            label={placeWords.other}
            tone="card"
            onPress={voice.lookFurther}
            style={{ borderRadius: 18 }}
          />
        }
      >
        {step.could.map((one, index) => (
          <Choice
            key={one.place.overtureId ?? one.saved?.id ?? index}
            label={one.place.name}
            about={[
              one.place.kind,
              one.place.address,
              one.metresAway === undefined ? undefined : distance(one.metresAway),
            ]
              .filter(Boolean)
              .join(", ")}
            onPress={() => voice.pickPlace(one)}
          />
        ))}
      </Sheet>
    );
  }
  if (ask) {
    return (
      <Sheet title={personWords.title} about={personWords.about(ask.heard)} onClose={voice.skip}>
        {ask.could.map((name) => (
          <Choice key={name} label={name} onPress={() => voice.answer(name)} />
        ))}
        <Choice label={personWords.neither} onPress={() => voice.answer(ask.heard)} />
      </Sheet>
    );
  }
  return null;
}

/** What someone reads before they turn it on, from the microphone or from Settings. */
export function TurnOnSheet({ onYes, onClose }: { onYes: () => void; onClose: () => void }) {
  return (
    <Sheet
      title={turnOnWords.title}
      onClose={onClose}
      footer={<Answers yes={turnOnWords.yes} no={turnOnWords.no} onYes={onYes} onNo={onClose} />}
    >
      {turnOnWords.text.map((text) => (
        <Text key={text} style={{ lineHeight: 24 }}>
          {text}
        </Text>
      ))}
      <View style={{ alignSelf: "flex-start" }}>
        <TextButton
          label={turnOnWords.privacy}
          onPress={() => void openPage(`${serverAddress}/privacy`)}
        />
      </View>
    </Sheet>
  );
}

export function DownloadSheet({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [state, setState] = useState<"ask" | "waiting" | "failed">("ask");
  const [part, setPart] = useState(0);
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    const hearing = listener?.addListener("download", (event) => setPart(event.part));
    return () => {
      isOpen.current = false;
      hearing?.remove();
    };
  }, []);
  const download = async () => {
    setState("waiting");
    try {
      await listener?.downloadAsync();
      // Closing the sheet meant not now.
      if (isOpen.current) onDone();
    } catch (error) {
      console.error(error);
      if (isOpen.current) setState("failed");
    }
  };
  return (
    <Sheet
      title={downloadWords.title}
      onClose={onClose}
      footer={
        <Answers
          yes={downloadWords.yes}
          no={downloadWords.no}
          isBusy={state === "waiting"}
          onYes={() => void download()}
          onNo={onClose}
        />
      }
    >
      <Text style={{ lineHeight: 24 }}>{downloadWords.text}</Text>
      {state === "waiting" ? (
        <Loading
          text={
            part > 0 ? `${downloadWords.waiting} ${Math.round(part * 100)}%` : downloadWords.waiting
          }
        />
      ) : null}
      {state === "failed" ? (
        <Text accessibilityRole="alert" weight={600}>
          {downloadWords.failed}
        </Text>
      ) : null}
    </Sheet>
  );
}

export function Answers({
  yes,
  no,
  isBusy = false,
  onYes,
  onNo,
}: {
  yes: string;
  no: string;
  isBusy?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Button label={yes} disabled={isBusy} onPress={onYes} style={{ borderRadius: 18 }} />
      <Pressable accessibilityRole="button" onPress={onNo} style={styles.no}>
        <Text weight={600}>{no}</Text>
      </Pressable>
    </View>
  );
}

function Choice({ label, about, onPress }: { label: string; about?: string; onPress: () => void }) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Text weight={600} size={17}>
        {label}
      </Text>
      {about ? (
        <Text size={15} colour={colours.muted}>
          {about}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  small: {
    width: 56,
    minHeight: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  foot: { borderTopWidth: 1, paddingHorizontal: 20, paddingTop: 11 },
  panel: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 6,
  },
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
  done: { borderRadius: 14, marginTop: 8 },
  no: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  choice: {
    minHeight: 56,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    justifyContent: "center",
    gap: 2,
  },
});
