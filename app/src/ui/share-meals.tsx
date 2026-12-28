import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, Share, StyleSheet, View } from "react-native";
import { linkedNames, linkNames } from "../linked";
import { facePhoto, peopleYouKnow, useLists } from "../lists";
import { eachName } from "../names";
import { useEveryone } from "../people";
import { countOf } from "../places";
import {
  askToShare,
  makeInvite,
  readSharing,
  refreshSharing,
  stopInvites,
  useSharing,
} from "../sharing";
import { similarNames } from "../similar-names";
import { namesToAskWith } from "../table-people";
import { useTheme } from "../theme";
import { Button } from "./button";
import { CodeToScan } from "./code-to-scan";
import { useConfirm } from "./confirm";
import { Face } from "./face";
import { TextButton } from "./place-search";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { useWork } from "./work";

/** How often to look for a yes while someone may be scanning the code. */
const lookEvery = 4000;

/** The ways to ask someone to your table: a name in your diary, or anyone without `name`. */
export function ShareMealsSheet({ name, onClose }: { name?: string; onClose: () => void }) {
  const { colours } = useTheme();
  const router = useRouter();
  const { lists } = useLists();
  const { people, asked, links } = useSharing();
  const codeLabel = name ? `A code for ${name} to scan` : "A code to scan";
  const waiting = links + asked.length;
  const { busy, problem, run } = useWork();
  const confirm = useConfirm();
  // The code and the message are one invite, so that only one person can use them.
  const [invite, setInvite] = useState<{ link: string; links: number }>();
  const [isShowing, setIsShowing] = useState(false);

  const left = peopleYouKnow("", { lists })
    .filter(({ id }) => !people.some((one) => one.id === id))
    .map((member) => ({ ...member, visits: 0 }));
  const everyone = useEveryone();
  const alike = name ? similarNames(name, left) : [];
  const known = [...alike, ...left.filter((one) => !alike.includes(one))];

  useEffect(() => {
    if (!isShowing) return;
    const looking = setInterval(() => void refreshSharing().catch(() => undefined), lookEvery);
    return () => clearInterval(looking);
  }, [isShowing]);

  const inviteOnce = async () => {
    if (invite) {
      await refreshSharing();
      // With fewer than there were, one was used. It may be this one, and a new one always works.
      if (readSharing().links >= invite.links) return invite.link;
    }
    const link = await makeInvite(name ? [name] : []);
    setInvite({ link, links: readSharing().links });
    return link;
  };
  const send = () =>
    run(async () => {
      const link = await inviteOnce();
      await Share.share({
        message: `Join my table in TasteDiary, so we both see the visits we were at. It needs the newest version: ${link}`,
      });
    });
  const show = () =>
    run(async () => {
      await inviteOnce();
      setIsShowing(true);
      AccessibilityInfo.announceForAccessibility(codeLabel);
    });
  const askToStop = () =>
    confirm(
      "Take back invites and requests?",
      "Nobody can say yes to any of them after that. You can send new ones.",
      "Take back",
      () =>
        run(async () => {
          await stopInvites();
          setInvite(undefined);
          setIsShowing(false);
        }),
    );

  return (
    <Sheet
      title={name ? `Add ${name} to your table` : "Add to your table"}
      about="You’ll both see visits you tag each other in, and each other’s average scores and top three places. You both agree first."
      onClose={onClose}
    >
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {known.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" weight={600} size={17}>
            {name ? `Is ${name} in your lists?` : "In your lists"}
          </Text>
          {known.map((person) => {
            const shared = lists.filter((list) =>
              list.people.some((one) => one.id === person.id && one.joined),
            );
            const more = shared.length - 1;
            return (
              <View key={person.id} style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${person.name}’s profile`}
                  hitSlop={1}
                  onPress={() => {
                    onClose();
                    router.push({ pathname: "/person/[id]", params: { id: person.id } });
                  }}
                >
                  <Face name={person.name} photo={facePhoto(person)} size={42} />
                </Pressable>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text weight={600} size={17}>
                    {person.name}
                  </Text>
                  <Text size={14} colour={colours.muted}>
                    {`In ${shared[0]?.name}${more > 0 ? ` and ${countOf(more, "more list", "more lists")}` : ""} with you`}
                  </Text>
                </View>
                {asked.some(({ id }) => id === person.id) ? (
                  <Text weight={600} size={15} colour={colours.muted}>
                    Asked
                  </Text>
                ) : (
                  <Button
                    label="Ask"
                    accessibilityLabel={`Ask ${person.name}`}
                    tone="card"
                    height={44}
                    disabled={busy}
                    onPress={() =>
                      run(async () => {
                        // Asking under this name says that it is theirs.
                        if (name) linkNames(person.id, eachName([...linkedNames(person.id), name]));
                        await askToShare(person.id, namesToAskWith(person, everyone));
                        AccessibilityInfo.announceForAccessibility(`Asked ${person.name}`);
                      })
                    }
                  />
                )}
              </View>
            );
          })}
        </View>
      ) : null}
      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" weight={600} size={17}>
          {`${known.length > 0 ? "Or let" : "Let"} ${name ?? "someone"} scan a code, or send an invite`}
        </Text>
        {isShowing && invite ? (
          <View style={{ alignItems: "center" }}>
            <CodeToScan link={invite.link} label={codeLabel} size={220} />
          </View>
        ) : (
          <Button
            label="Show a code to scan"
            tone="card"
            disabled={busy}
            onPress={show}
            style={styles.button}
          />
        )}
        <Button label="Send an invite" disabled={busy} onPress={send} style={styles.button} />
        <Text size={14} colour={colours.muted} style={{ lineHeight: 20 }}>
          It opens TasteDiary, or says how to get it. It works for one person, once, within 14 days.
        </Text>
      </View>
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

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
  button: { borderRadius: 18 },
});
