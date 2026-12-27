import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { X } from "lucide-react-native";
import { useCallback } from "react";
import { Platform, ScrollView, Share, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { messageFor, whenWords } from "../../surprise-words";
import {
  deleteSurprise,
  isLinkSaved,
  linkOf,
  refreshPlanned,
  startOf,
  usePlanned,
} from "../../surprises";
import { useTheme } from "../../theme";
import { Button, RoundButton } from "../../ui/button";
import { useConfirm } from "../../ui/confirm";
import { TextButton } from "../../ui/place-search";
import { useNow } from "../../ui/surprise-lines";
import { Text } from "../../ui/text";
import { useWork } from "../../ui/work";

/**
 * A surprise that someone planned: its link, its guesses and a way to change it. It doesn't say where
 * the dinner is, because the diary leads here with one tap and the guest may be the one who taps.
 */
export default function PlannedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const surprise = usePlanned().find((one) => one.id === id);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const confirm = useConfirm();
  const now = useNow();
  const { busy, problem, run } = useWork();
  useFocusEffect(useCallback(() => void refreshPlanned(), []));
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const link = linkOf(id);
  const share = () => {
    if (!surprise || !link) return;
    run(async () => {
      await Share.share({ message: messageFor(surprise.guest, link) });
    });
  };
  const remove = () =>
    confirm(
      "Delete this surprise?",
      `The link will stop working${surprise ? ` for ${surprise.guest}` : ""}, and the guesses will be gone.`,
      "Delete",
      () =>
        run(async () => {
          await deleteSurprise(id);
          close();
        }),
    );

  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  const when = surprise && whenWords(surprise);
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colours.background }}
      contentContainerStyle={{
        padding: 20,
        paddingTop: top,
        paddingBottom: insets.bottom + 20,
        gap: 24,
      }}
    >
      <View style={styles.head}>
        <Text accessibilityRole="header" weight={700} size={28} style={{ flex: 1 }}>
          {surprise ? `Surprise for ${surprise.guest}` : "This surprise is over"}
        </Text>
        <RoundButton label="Close" icon={X} onPress={close} />
      </View>
      {surprise && when ? (
        <>
          <View style={[styles.card, { backgroundColor: colours.card }]}>
            <Text weight={600} size={18}>
              {when.day}, {when.time}
            </Text>
            <Text>Meeting at {surprise.meet}</Text>
            <Text size={15} colour={colours.muted}>
              The place isn’t shown here, in case {surprise.guest} sees your phone.
            </Text>
          </View>
          <View style={{ gap: 10 }}>
            <Text accessibilityRole="header" weight={600} size={20}>
              Guesses
            </Text>
            {surprise.guesses.length === 0 ? (
              <Text colour={colours.muted}>No guesses yet</Text>
            ) : (
              surprise.guesses.map(({ clue, text }) => (
                <View key={clue} accessible style={[styles.guess, { borderColor: colours.saucer }]}>
                  <Text size={15} colour={colours.muted}>
                    {surprise.clues[clue - 1]}
                  </Text>
                  <Text weight={600} size={17}>
                    {text}
                  </Text>
                </View>
              ))
            )}
          </View>
          <View style={{ gap: 10 }}>
            {problem ? (
              <Text accessibilityRole="alert" weight={600}>
                {problem}
              </Text>
            ) : null}
            {link && !isLinkSaved(id) ? (
              <Text accessibilityRole="alert" weight={600}>
                This phone couldn’t save the link. Share it now, before you close the app.
              </Text>
            ) : null}
            {link ? (
              <Button label="Share the link again" onPress={share} style={styles.button} />
            ) : (
              <Text colour={colours.muted}>
                The link can only be shared from the phone you made it on.
              </Text>
            )}
            {startOf(surprise) > now ? (
              <Button
                label="Change the surprise"
                tone="card"
                disabled={busy}
                onPress={() => router.push({ pathname: "/plan-surprise", params: { id } })}
                style={styles.button}
              />
            ) : null}
            <View style={{ alignSelf: "center" }}>
              <TextButton label="Delete the surprise" onPress={remove} />
            </View>
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  card: { padding: 18, gap: 6, borderRadius: 24 },
  guess: { gap: 2, paddingTop: 10, borderTopWidth: 1 },
  button: { borderRadius: 18 },
});
