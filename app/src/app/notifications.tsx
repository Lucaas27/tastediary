import { useEffect, useState } from "react";
import { AppState, Linking, StyleSheet, Switch, View } from "react-native";
import { useProfile } from "../account";
import { isAllowed, saidNo, readWanted, saveWanted, type Wanted } from "../notices";
import { useInvited } from "../invitations";
import { areAlertsOn, turnAlerts } from "../surprise-alerts";
import { useIsSurpriseOn, usePlanned } from "../surprises";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { ListsNeedAccount } from "../ui/lists-need-account";
import { SettingsGroup, SettingsPage } from "../ui/settings-page";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

const kinds: { kind: keyof Wanted; label: string; about: string }[] = [
  { kind: "invitations", label: "Invitations", about: "Someone asks you into a list" },
  { kind: "comments", label: "Comments", about: "On your visits, or after yours" },
  { kind: "reactions", label: "Reactions", about: "On your visits" },
  { kind: "meals", label: "Visits with you", about: "Someone adds a visit you were there for" },
];

/** Which notifications this phone gets. The iPhone asks for permission at the first one. */
export default function NotificationsScreen() {
  const { colours } = useTheme();
  const me = useProfile()?.id;
  const { busy, problem, run } = useWork();
  const [wanted, setWanted] = useState(readWanted);
  /** Undefined until the iPhone says. */
  const [allowed, setAllowed] = useState<boolean>();
  const [isRefused, setRefused] = useState(false);

  useEffect(() => {
    const look = () =>
      void isAllowed().then(
        (now) => {
          setAllowed(now);
          if (now) setRefused(false);
        },
        (error: unknown) => console.error(error),
      );
    look();
    // They may come back from the iPhone's settings.
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => back.remove();
  }, []);

  const change = (kind: keyof Wanted, on: boolean) => {
    if (busy) return;
    const next = { ...wanted, [kind]: on };
    // At once, so that the switch doesn't jump back while the server answers.
    setWanted(next);
    run(async () => {
      let isSaved = false;
      try {
        isSaved = await saveWanted(next);
        setRefused(!isSaved);
        if (isSaved && on) setAllowed(true);
      } finally {
        if (!isSaved) setWanted(wanted);
      }
    });
  };
  // Not while the iPhone is still asking.
  const isOff = !busy && (isRefused || (allowed === false && Object.values(wanted).includes(true)));

  if (!me) {
    return (
      <SettingsPage title="Notifications" backTo="/settings">
        <ListsNeedAccount />
        <SurpriseAlerts isSaid={false} />
      </SettingsPage>
    );
  }
  return (
    <SettingsPage title="Notifications" backTo="/settings">
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {isOff ? <AreOff /> : null}
      <SettingsGroup>
        {kinds.map(({ kind, label, about }) => (
          <Choice
            key={kind}
            label={label}
            about={about}
            on={wanted[kind]}
            disabled={busy}
            onChange={(on) => change(kind, on)}
          />
        ))}
      </SettingsGroup>
      <SurpriseAlerts isSaid={isOff} />
      <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
        Nothing else, and never adverts. They name the person and the list, not what was said. For a
        visit with you, only the person.
      </Text>
    </SettingsPage>
  );
}

function AreOff() {
  const { colours } = useTheme();
  return (
    <View style={[styles.off, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="alert">
        Notifications are off for TasteDiary in your iPhone’s settings.
      </Text>
      <Button label="Open Settings" height={44} onPress={() => void Linking.openSettings()} />
    </View>
  );
}

function Choice({
  label,
  about,
  on,
  disabled = false,
  onChange,
}: {
  label: string;
  about: string;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  const { colours } = useTheme();
  return (
    <View style={styles.row}>
      <View style={{ flexShrink: 1 }}>
        <Text weight={500}>{label}</Text>
        <Text size={14} colour={colours.muted}>
          {about}
        </Text>
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={about}
        value={on}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colours.accent, false: colours.saucer }}
        ios_backgroundColor={colours.saucer}
        style={{ alignSelf: "center" }}
      />
    </View>
  );
}

/**
 * This phone sets these for itself, so they need no account. They start on. `isSaid` is whether the page
 * says already that the iPhone keeps them off.
 */
function SurpriseAlerts({ isSaid }: { isSaid: boolean }) {
  const isOnServer = useIsSurpriseOn();
  const hasAny = [...useInvited(), ...usePlanned()].length > 0;
  const [on, setOn] = useState(areAlertsOn);
  const [isRefused, setIsRefused] = useState(false);
  useEffect(() => {
    const look = () => void saidNo().then(setIsRefused, () => undefined);
    look();
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => back.remove();
  }, []);
  if (!isOnServer && !hasAny) return null;
  return (
    <>
      {on && hasAny && isRefused && !isSaid ? <AreOff /> : null}
      <SettingsGroup>
        <Choice
          label="Surprise dinners"
          about="A new clue, dinner time and the morning after"
          on={on}
          onChange={(next) => {
            setOn(next);
            void turnAlerts(next).then(async () => setIsRefused(await saidNo()));
          }}
        />
      </SettingsGroup>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  off: { borderRadius: 22, padding: 16, gap: 12 },
});
