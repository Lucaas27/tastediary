import { useIsFocused, useRouter } from "expo-router";
import { Lock, Plus, Users } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useProfile } from "../account";
import { type Audience, newListId, saveList } from "../lists";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Choice } from "./choice";
import { Field } from "./field";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { useWork } from "./work";

/** The row that makes a list, above the others or, `isSmall`, among the ticks of a form. */
export function NewListRow({
  isSmall = false,
  text,
  onPress,
}: {
  isSmall?: boolean;
  text?: string;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={["New list", text].filter(Boolean).join(", ")}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        isSmall && styles.smallRow,
        { opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={[styles.plus, isSmall && styles.smallPlus, { borderColor: colours.muted }]}>
        <Plus size={isSmall ? 18 : 26} color={colours.accent} strokeWidth={2.5} />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text weight={600} size={isSmall ? 17 : 18} colour={colours.accent}>
          New list
        </Text>
        {text ? (
          <Text size={14} colour={colours.muted}>
            {text}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** How long a screen takes to slide away, and some more, in milliseconds. */
const slidesAway = 800;

/**
 * Makes a list without leaving the form it is for. Someone without an account can sign in first, and
 * comes back to go on with it.
 */
export function NewListInForm({ onMade }: { onMade: (listId: string) => void }) {
  const me = useProfile()?.id;
  const router = useRouter();
  const isFocused = useIsFocused();
  const [step, setStep] = useState<"asked" | "signing in">();
  const [taps, setTaps] = useState(0);
  const close = () => setStep(undefined);
  // An iPhone opens no sheet while the screen above is still closing, and never tries again. The rules
  // and the name can come after signing in, so this waits until the form is back.
  const isBack = step === "signing in" && isFocused && me !== undefined;
  useEffect(() => {
    if (!isBack) return;
    const timer = setTimeout(() => setStep("asked"), slidesAway);
    return () => clearTimeout(timer);
  }, [isBack]);
  return (
    <>
      <NewListRow
        isSmall
        text={me ? undefined : "Needs an account"}
        onPress={() => {
          setStep("asked");
          setTaps(taps + 1);
        }}
      />
      {step !== "asked" ? null : me ? (
        <NewListSheet
          // A new one for each tap, in case the phone didn't open the last.
          key={taps}
          onClose={close}
          onMade={(id) => {
            close();
            onMade(id);
          }}
        />
      ) : (
        <AccountSheet
          onClose={close}
          onSignIn={() => {
            setStep("signing in");
            router.push({ pathname: "/sign-in", params: { then: "back" } });
          }}
        />
      )}
    </>
  );
}

function NewListSheet({
  onClose,
  onMade,
}: {
  onClose: () => void;
  onMade: (listId: string) => void;
}) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  // Once for each new list, so that trying again after a lost answer doesn't make two.
  const [id] = useState(newListId);
  const [name, setName] = useState("");
  const [audience, setAudience] = useState<Audience>("me");
  return (
    <Sheet
      title="New list"
      // It is on its way, and goes on the form when it is made.
      onClose={() => busy || onClose()}
      onLeave={onClose}
      footer={
        <View style={{ gap: 10 }}>
          {problem ? (
            <Text accessibilityRole="alert" weight={600}>
              {problem}
            </Text>
          ) : null}
          <Button
            label="Make the list"
            disabled={busy || name.trim() === ""}
            onPress={() =>
              run(async () => {
                await saveList({ id, name: name.trim(), audience });
                onMade(id);
              })
            }
            style={{ borderRadius: 18 }}
          />
        </View>
      }
    >
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        maxLength={50}
        returnKeyType="done"
        autoFocus
      />
      <View accessibilityRole="radiogroup" style={{ gap: 10, marginTop: 6 }}>
        <Text accessibilityRole="header" weight={600} size={17}>
          Who can see it?
        </Text>
        <Choice
          icon={Lock}
          label="Only me"
          text="Nobody else can open it"
          isChosen={audience === "me"}
          onPress={() => setAudience("me")}
        />
        <Choice
          icon={Users}
          label="People I choose"
          text="Invite them later, from the list"
          isChosen={audience === "people"}
          onPress={() => setAudience("people")}
        />
      </View>
      <Text size={15} colour={colours.muted}>
        You can make it public later, from the list.
      </Text>
    </Sheet>
  );
}

function AccountSheet({ onClose, onSignIn }: { onClose: () => void; onSignIn: () => void }) {
  const { colours } = useTheme();
  return (
    <Sheet
      title="Lists need an account"
      onClose={onClose}
      footer={
        <View style={{ gap: 6 }}>
          <Button
            label="Sign in or create an account"
            maxFontSizeMultiplier={1.3}
            onPress={onSignIn}
            style={{ borderRadius: 18 }}
          />
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.later}>
            <Text weight={600}>Not now</Text>
          </Pressable>
        </View>
      }
    >
      <Text colour={colours.muted} style={{ lineHeight: 24 }}>
        An account lets you put visits in a list, and share it with people you choose. Your diary
        works without one.
      </Text>
      <Text colour={colours.muted} style={{ lineHeight: 24 }}>
        This visit stays here while you sign in.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
  smallRow: { minHeight: 60, paddingVertical: 8, gap: 14 },
  // As big as the picture of a list, which it lines up with.
  plus: {
    width: 76,
    height: 76,
    borderRadius: 20,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  smallPlus: { width: 36, height: 36, borderRadius: 12 },
  later: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
