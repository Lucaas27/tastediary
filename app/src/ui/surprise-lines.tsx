import { useFocusEffect, useRouter } from "expo-router";
import { ChevronRight, Gift, type LucideIcon } from "lucide-react-native";
import { useCallback, useState } from "react";
import { AppState, Pressable, StyleSheet } from "react-native";
import { useInvited } from "../invitations";
import { useEntries } from "../places";
import { isScored } from "../surprise-alerts";
import { discoverLine, invitedLine, plannedLine, surpriseTitle } from "../surprise-words";
import { refreshPlannedIfNeeded, startOf, useIsSurpriseOn, usePlanned } from "../surprises";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Text } from "./text";

/** Whether to show a way to plan one. Nobody sees it until the server has it on. */
function useCanSurprise() {
  useFocusEffect(useCallback(() => void refreshPlannedIfNeeded(), []));
  return useIsSurpriseOn();
}

/** One line that leads to something ahead, such as a surprise dinner. */
export function DiaryLine({
  text,
  icon: Icon = Gift,
  isInset = false,
  onPress,
}: {
  text: string;
  icon?: LucideIcon;
  /** For a page without room of its own at the sides. */
  isInset?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.line,
        isInset && styles.inset,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Icon size={20} color={colours.highlight} />
      <Text weight={500} size={16} style={{ flex: 1, lineHeight: 22 }}>
        {text}
      </Text>
      <ChevronRight size={18} color={colours.muted} />
    </Pressable>
  );
}

/** In Discover. It starts by choosing a place. */
export function DiscoverSurprise() {
  const router = useRouter();
  return useCanSurprise() ? (
    <DiaryLine text={discoverLine} onPress={() => router.push("/plan-surprise")} />
  ) : null;
}

/** On the page of a place that someone wants to try, or has been to. */
export function PlanSurprise({ placeId }: { placeId: string }) {
  const router = useRouter();
  return useCanSurprise() ? (
    <Button
      label={surpriseTitle}
      icon={Gift}
      tone="card"
      onPress={() => router.push({ pathname: "/plan-surprise", params: { placeId } })}
      style={{ borderRadius: 18 }}
    />
  ) : null;
}

/** The time, brought up to date while the screen is in front. */
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useFocusEffect(
    useCallback(() => {
      const look = () => setNow(Date.now());
      look();
      const timer = setInterval(look, 30_000);
      const back = AppState.addEventListener("change", (state) => {
        if (state === "active") look();
      });
      return () => {
        clearInterval(timer);
        back.remove();
      };
    }, []),
  );
  return now;
}

/**
 * At the top of the diary: each surprise that someone planned, until the dinner, and each that they were
 * invited to, until it ends or has a score. None says the place, because the guest may see the phone.
 */
export function DiarySurprises() {
  const router = useRouter();
  const planned = usePlanned();
  const invited = useInvited();
  const entries = useEntries();
  const now = useNow();
  useFocusEffect(useCallback(() => void refreshPlannedIfNeeded(), []));
  return (
    <>
      {planned
        .filter((one) => startOf(one) > now)
        .map((one) => (
          <DiaryLine
            key={one.id}
            isInset
            text={plannedLine(one, now)}
            onPress={() => router.push({ pathname: "/planned/[id]", params: { id: one.id } })}
          />
        ))}
      {invited
        .filter(
          ({ invitation }) => Date.parse(invitation.ends) > now && !isScored(invitation, entries),
        )
        .map(({ id, invitation }) => (
          <DiaryLine
            key={id}
            isInset
            text={invitedLine(invitation, now)}
            onPress={() => router.push({ pathname: "/surprise", params: { id } })}
          />
        ))}
    </>
  );
}

const styles = StyleSheet.create({
  line: {
    minHeight: 52,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  inset: { marginHorizontal: 20, marginTop: 14, marginBottom: 6 },
});
