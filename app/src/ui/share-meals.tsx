import { useRouter } from "expo-router";
import { ChevronRight, type LucideIcon, ScanLine, Send, Smartphone } from "lucide-react-native";
import { useState } from "react";
import { AccessibilityInfo, Pressable, Share, StyleSheet, View } from "react-native";
import { codeIn } from "../account-code";
import { inviteId, noteInvited, takeBackInvites } from "../invited";
import { linkedNames, linkNames } from "../linked";
import { type Audience, facePhoto, useLists } from "../lists";
import { eachName, sameName } from "../names";
import { useEveryone } from "../people";
import {
  agreeToMeals,
  askByCode,
  askToShare,
  makeInvite,
  readSharing,
  refreshSharing,
  sharesMeals,
  useSharing,
} from "../sharing";
import { similarNames } from "../similar-names";
import { type AccountHere, namesToAskWith, useAccounts } from "../table-people";
import { useTheme } from "../theme";
import { noteShared } from "./ask-to-notify";
import { Button } from "./button";
import { useConfirm } from "./confirm";
import { Face } from "./face";
import { Field } from "./field";
import { TextButton } from "./place-search";
import { ScanCode } from "./scan-code";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { useWork } from "./work";

const whatBoth =
  "You’ll both see visits you tag each other in, and each other’s average scores and top three places. You both agree first.";

/** It may be the first that someone hears of TasteDiary. `list` is the name of a list that it is for too. */
const messageFor = (link: string, list?: string) =>
  [
    "I keep a diary of the places I eat and drink in TasteDiary.",
    `Join my table, and we’ll both see the visits we tag each other in, and each other’s scores.${
      list ? ` You’ll also join my list “${list}” and see what’s in it.` : ""
    }`,
    link,
  ].join("\n\n");

/**
 * The ways to ask someone to your table: a name in your diary, or anyone without `name`. With a `list` of
 * yours, one yes is for both. The app never says who has an account, so whoever asks chooses the way.
 */
export function ShareMealsSheet({
  name,
  list,
  code: given,
  onInvited,
  onClose,
}: {
  name?: string;
  list?: { id: string; name: string; audience: Audience };
  /** An account code that was just scanned. */
  code?: string;
  /** Someone called `name` was asked, by the invite with this ID. */
  onInvited?: (id: string) => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const { asked, links } = useSharing();
  const waiting = links + asked.length;
  const { busy, problem, run } = useWork();
  const confirm = useConfirm();
  const accounts = useAccounts();
  const everyone = useEveryone();
  const [isTyping, setIsTyping] = useState(given !== undefined);
  // One that was made and not sent is used the next time, so that trying again doesn't use up another.
  const [invite, setInvite] = useState<{
    link: string;
    isForList: boolean;
    links: number;
    id?: string;
  }>();

  // For a name, only those that could be them: whoever you said they are, or anyone you haven't named.
  const isIn = useLists().lists.find(({ id }) => id === list?.id)?.people ?? [];
  const left = accounts.filter(
    ({ account, names, isSharer }) =>
      !isIn.some(({ id }) => id === account.id) &&
      (!isSharer ||
        readSharing().people.some((one) => one.id === account.id && !sharesMeals(one))) &&
      (!name || names.length === 0 || names.some((one) => sameName(one, name))),
  );
  const isThem = name ? left.filter(({ names }) => names.length > 0) : [];
  const alike = name
    ? similarNames(
        name,
        left.map((here) => ({ name: here.account.name, visits: 0, here })),
      ).map(({ here }) => here)
    : [];
  const known =
    isThem.length > 0 ? isThem : [...alike, ...left.filter((one) => !alike.includes(one))];

  const names = name ? [name] : [];
  /** Only an invite to a name is noted, so any other has no ID. */
  const newId = (to?: string) => (name ? inviteId(to) : undefined);
  const wasInvited = (id: string | undefined, by: "link" | "request", to?: string) => {
    noteShared();
    if (!name || !id) return;
    noteInvited({ id, name, by, to });
    onInvited?.(id);
  };
  const send = () =>
    run(async () => {
      let one = invite;
      if (one) {
        await refreshSharing();
        // With fewer than there were, it may have been used. A new one always works.
        if (readSharing().links < one.links) one = undefined;
      }
      if (!one) {
        const id = newId();
        one = { ...(await makeInvite(names, list?.id, id)), links: readSharing().links, id };
        setInvite(one);
      }
      const { action } = await Share.share({
        message: messageFor(one.link, one.isForList ? list?.name : undefined),
      });
      if (action === Share.dismissedAction) return;
      // The next one is for somebody else.
      setInvite(undefined);
      wasInvited(one.id, "link");
    });
  const askThem = ({ account, isSharer }: AccountHere) =>
    run(async () => {
      const to = account.code ?? account.id;
      const id = newId(to);
      if (isSharer) await agreeToMeals(account.id, id);
      else {
        // Asking under this name says that it is theirs.
        if (name) linkNames(account.id, eachName([...linkedNames(account.id), name]));
        await askToShare(account.id, namesToAskWith(account, everyone), list?.id, id);
      }
      wasInvited(id, "request", to);
      AccessibilityInfo.announceForAccessibility(`Asked ${account.name}`);
    });
  const askToStop = () =>
    confirm(
      "Take back invites and requests?",
      "Nobody can say yes to any of them after that. You can send new ones.",
      "Take back",
      () =>
        run(async () => {
          await takeBackInvites();
          setInvite(undefined);
        }),
    );

  const title = list
    ? `Invite ${name ?? "someone"} to “${list.name}”`
    : name
      ? `Add ${name} to your table`
      : "Add to your table";
  const about = list
    ? `They come to your table too, with one yes for both. ${whatBoth}${list.audience === "public" ? " This list is public, so everyone sees what they put in it." : ""}`
    : whatBoth;

  if (isTyping)
    return (
      <ByCode
        title={title}
        name={name}
        given={given}
        onSend={async (code) => {
          const id = newId(code);
          await askByCode(code, names, list?.id, id);
          wasInvited(id, "request", code);
        }}
        onBack={given ? undefined : () => setIsTyping(false)}
        onClose={onClose}
      />
    );
  return (
    <Sheet title={title} onClose={onClose}>
      <About>{about}</About>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {known.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" weight={600} size={17}>
            {isThem.length > 0
              ? "You know their account"
              : name
                ? `Is ${name} one of these?`
                : "People you know"}
          </Text>
          {known.map((here) => (
            <KnownPerson
              key={here.account.id}
              here={here}
              isAsked={
                asked.some(({ id }) => id === here.account.id) ||
                readSharing().people.some(
                  ({ id, meals }) => id === here.account.id && meals?.mine === true,
                )
              }
              busy={busy}
              onAsk={() => askThem(here)}
              onClose={onClose}
            />
          ))}
        </View>
      ) : null}
      {isThem.length > 0 ? null : (
        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" weight={600} size={17}>
            {known.length > 0 ? "Or somebody else" : `How do you want to invite ${name ?? "them"}?`}
          </Text>
          <Way
            icon={Smartphone}
            label="They have TasteDiary"
            text="Type or scan their account code"
            disabled={busy}
            onPress={() => setIsTyping(true)}
          />
          <Way
            icon={Send}
            label="Send a link"
            text="It opens TasteDiary, or says how to get it. It works for one person, once, within 14 days."
            disabled={busy}
            onPress={send}
          />
        </View>
      )}
      {waiting > 0 ? (
        <View>
          <Text size={14} colour={colours.muted}>
            {waiting === 1
              ? "1 invite or request hasn’t been answered yet."
              : `${waiting} invites and requests haven’t been answered yet.`}
          </Text>
          <TextButton label="Take back invites and requests" onPress={askToStop} />
        </View>
      ) : null}
    </Sheet>
  );
}

/** Scrolls with the rest, because at a large text size it would leave no room for the rest. */
function About({ children }: { children: string }) {
  const { colours } = useTheme();
  return <Text colour={colours.muted}>{children}</Text>;
}

/** Asks whoever has a code. What it says afterwards is the same for every code. */
function ByCode({
  title,
  name,
  given = "",
  onSend,
  onBack,
  onClose,
}: {
  title: string;
  name?: string;
  given?: string;
  onSend: (code: string) => Promise<void>;
  onBack?: () => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  const [typed, setTyped] = useState(given);
  const [isSent, setIsSent] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const code = codeIn(typed);
  const send = () =>
    run(async () => {
      if (!code) return;
      await onSend(code);
      setIsSent(true);
      AccessibilityInfo.announceForAccessibility(sentWords);
    });
  if (isSent)
    return (
      <Sheet
        title="Request sent"
        onClose={onClose}
        footer={<Button label="Done" onPress={onClose} style={styles.button} />}
      >
        <Text style={{ lineHeight: 24 }}>{sentWords}</Text>
        <Text colour={colours.muted} style={{ lineHeight: 24 }}>
          It waits in their app. We can’t tell you whether a code is right, so check it with them if
          you don’t hear.
        </Text>
        <TextButton
          label="Try another code"
          onPress={() => {
            setTyped("");
            setIsSent(false);
          }}
        />
      </Sheet>
    );
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <Button
          label={busy ? "One moment…" : "Send request"}
          disabled={busy || !code}
          onPress={send}
          style={styles.button}
        />
      }
    >
      <About>
        {`Ask ${name ?? "them"} for the code behind the code button on Your table, or in Settings. They’ll see your name and account code.`}
      </About>
      <Field
        label={name ? `${name}’s account code` : "Their account code"}
        placeholder="For example K7F2-9QD4"
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={send}
        returnKeyType="send"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={20}
      />
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <Button
        label="Scan their code"
        icon={ScanLine}
        tone="card"
        disabled={busy}
        onPress={() => setIsScanning(true)}
        style={styles.button}
      />
      {onBack ? <TextButton label="Back" onPress={onBack} /> : null}
      {isScanning ? (
        <ScanCode
          onCode={(found) => {
            setTyped(found);
            setIsScanning(false);
          }}
          onClose={() => setIsScanning(false)}
        />
      ) : null}
    </Sheet>
  );
}

const sentWords = "If that code is right, they’ll get your request.";

/** One of the two ways to invite someone. */
function Way({
  icon: Icon,
  label,
  text,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  text: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={text}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.way,
        { backgroundColor: colours.card, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
      ]}
    >
      <Icon size={22} color={colours.accent} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={17}>
          {label}
        </Text>
        <Text size={14} colour={colours.muted} style={{ lineHeight: 20 }}>
          {text}
        </Text>
      </View>
      <ChevronRight size={20} color={colours.muted} />
    </Pressable>
  );
}

function KnownPerson({
  here: { account, about, isSharer },
  isAsked,
  busy,
  onAsk,
  onClose,
}: {
  here: AccountHere;
  isAsked: boolean;
  busy: boolean;
  onAsk: () => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const { id, name } = account;
  const face = <Face name={name} photo={facePhoto(account)} size={42} />;
  return (
    <View style={styles.row}>
      {isSharer ? (
        face
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name}’s profile`}
          hitSlop={1}
          onPress={() => {
            onClose();
            router.push({ pathname: "/person/[id]", params: { id } });
          }}
        >
          {face}
        </Pressable>
      )}
      <View style={{ flex: 1, gap: 1 }}>
        <Text weight={600} size={17}>
          {name}
        </Text>
        <Text size={14} colour={colours.muted}>
          {about}
        </Text>
      </View>
      {isAsked ? (
        <Text weight={600} size={15} colour={colours.muted}>
          Asked
        </Text>
      ) : (
        <Button
          label="Ask"
          accessibilityLabel={`Ask ${name}`}
          tone="card"
          height={44}
          disabled={busy}
          onPress={onAsk}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
  way: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 20,
  },
  button: { borderRadius: 18 },
});
