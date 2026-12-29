import { useEffect, useState } from "react";
import { AppState, Linking, StyleSheet, Switch, View } from "react-native";
import { useProfile } from "../account";
import {
  type Allowed,
  askNow,
  quietly,
  readAllowed,
  readWanted,
  saidNo,
  saveWanted,
  tellIfNew,
  type Wanted,
} from "../notices";
import { useInvited } from "../invitations";
import { arePlanAlertsOn, turnPlanAlerts } from "../plan-alerts";
import { isRecapOn } from "../recap";
import { turnRecap } from "../recap-alerts";
import { isReminderOn, readWhen, whenName } from "../reminder";
import { changeWhen, turnReminder } from "../reminder-alerts";
import { areAlertsOn, turnAlerts } from "../surprise-alerts";
import { useIsSurpriseOn, usePlanned } from "../surprises";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { ListsNeedAccount } from "../ui/lists-need-account";
import { SettingsGroup, SettingsPage } from "../ui/settings-page";
import { Text } from "../ui/text";
import { ValueRow, WhenSheet } from "../ui/when-sheet";
import { useWork } from "../ui/work";

const kinds: { kind: keyof Wanted; label: string; about: string }[] = [
  { kind: "invitations", label: "Invitations", about: "Someone asks you into a list" },
  { kind: "comments", label: "Comments", about: "On your visits, or after yours" },
  { kind: "reactions", label: "Reactions", about: "On your visits" },
  { kind: "meals", label: "Visits with you", about: "Someone adds a visit you were there for" },
];

/** Which notifications this phone gets. All are on until someone chooses, and the iPhone has the last word. */
export default function NotificationsScreen() {
  const { colours } = useTheme();
  const me = useProfile()?.id;
  const { busy, problem, run } = useWork();
  const [wanted, setWanted] = useState(readWanted);
  const [isReminded, setIsReminded] = useState(isReminderOn);
  const [hasMonths, setHasMonths] = useState(isRecapOn);
  const [hasPlans, setHasPlans] = useState(arePlanAlertsOn);
  /** Undefined until the iPhone says. */
  const [allowed, setAllowed] = useState<Allowed>();

  useEffect(() => {
    const look = () =>
      void readAllowed().then((now) => {
        setAllowed(now);
        if (now === "yes") tellIfNew().catch(quietly);
      }, quietly);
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
      try {
        // Turning one off is no reason for the iPhone to ask.
        await saveWanted(next, on);
      } catch (error) {
        setWanted(wanted);
        throw error;
      } finally {
        setAllowed(await readAllowed());
      }
    });
  };
  const allow = () =>
    run(async () => {
      try {
        await askNow();
      } finally {
        setAllowed(await readAllowed());
      }
    });
  /** For one that this phone sets by itself. */
  const turned = (work: Promise<void>) =>
    void work.then(async () => setAllowed(await readAllowed())).catch(quietly);
  const bySelf = (
    <SetByPhone
      isReminded={isReminded}
      onReminded={(on) => {
        setIsReminded(on);
        turned(turnReminder(on));
      }}
      hasMonths={hasMonths}
      onMonths={(on) => {
        setHasMonths(on);
        turned(turnRecap(on));
      }}
      hasPlans={hasPlans}
      onPlans={(on) => {
        setHasPlans(on);
        turned(turnPlanAlerts(on));
      }}
    />
  );
  // Not while the iPhone is still asking.
  const isWaiting =
    !busy &&
    (isReminded ||
      hasMonths ||
      hasPlans ||
      (me !== undefined && Object.values(wanted).includes(true)));
  const isOff = isWaiting && allowed === "no";
  const permission = isOff ? (
    <AreOff />
  ) : isWaiting && allowed === "not asked" ? (
    <Card
      words="Your iPhone hasn’t asked you about notifications yet. None arrive until you say yes."
      action="Allow notifications"
      onPress={allow}
    />
  ) : null;

  if (!me) {
    return (
      <SettingsPage title="Notifications" backTo="/settings">
        <ListsNeedAccount />
        {permission}
        {bySelf}
        <SurpriseAlerts isSaid={isOff} />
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
      {permission}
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
      {bySelf}
      <SurpriseAlerts isSaid={isOff} />
      <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
        Nothing else, and never adverts. They name the person and the list, not what was said. For a
        visit with you, only the person, and for a planned visit, the place.
      </Text>
    </SettingsPage>
  );
}

const AreOff = () => (
  <Card
    isAlert
    words="Notifications are off for TasteDiary in your iPhone’s settings."
    action="Open Settings"
    onPress={() => void Linking.openSettings()}
  />
);

function Card({
  words,
  action,
  isAlert = false,
  onPress,
}: {
  words: string;
  action: string;
  isAlert?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <View style={[styles.off, { backgroundColor: colours.card }]}>
      <Text accessibilityRole={isAlert ? "alert" : undefined}>{words}</Text>
      <Button label={action} height={44} onPress={onPress} />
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

/** The weekly reminder, the month and planned visits. This phone sets them for itself, so they need no account. */
function SetByPhone({
  isReminded,
  onReminded,
  hasMonths,
  onMonths,
  hasPlans,
  onPlans,
}: {
  isReminded: boolean;
  onReminded: (on: boolean) => void;
  hasMonths: boolean;
  onMonths: (on: boolean) => void;
  hasPlans: boolean;
  onPlans: (on: boolean) => void;
}) {
  const [when, setWhen] = useState(readWhen);
  const [isChoosing, setIsChoosing] = useState(false);
  return (
    <>
      <SettingsGroup>
        <Choice
          label="Weekly reminder"
          about="Only in a week when you logged nothing"
          on={isReminded}
          onChange={onReminded}
        />
        {isReminded ? (
          <ValueRow label="When" value={whenName(when)} onPress={() => setIsChoosing(true)} />
        ) : null}
        <Choice
          label="Your month"
          about="On the 1st, after a month with 3 visits or more"
          on={hasMonths}
          onChange={onMonths}
        />
        <Choice
          label="Planned visits"
          about="How it was, the morning after"
          on={hasPlans}
          onChange={onPlans}
        />
      </SettingsGroup>
      {isChoosing ? (
        <WhenSheet
          when={when}
          onWhen={(next) => {
            setWhen(next);
            void changeWhen(next);
          }}
          onClose={() => setIsChoosing(false)}
        />
      ) : null}
    </>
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
