import { useState } from "react";
import { Share, StyleSheet, View } from "react-native";
import { facePhoto, peopleYouKnow, useLists } from "../lists";
import { countOf } from "../places";
import { askToShare, makeInvite, stopInvites, useSharing } from "../sharing";
import { similarNames } from "../similar-names";
import { useTheme } from "../theme";
import { Button } from "./button";
import { CodeToScan } from "./code-to-scan";
import { useConfirm } from "./confirm";
import { Face } from "./face";
import { TextButton } from "./place-search";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { useWork } from "./work";

/** The ways to ask someone in your diary to share scores. */
export function ShareScoresSheet({ name, onClose }: { name: string; onClose: () => void }) {
  const { colours } = useTheme();
  const { lists } = useLists();
  const { people, asked, links } = useSharing();
  const { busy, problem, run } = useWork();
  const confirm = useConfirm();
  // The code and the message are one invite, so that only one person can use them.
  const [link, setLink] = useState<string>();
  const [isShowing, setIsShowing] = useState(false);

  const left = peopleYouKnow("", { lists })
    .filter(({ id }) => !people.some((one) => one.id === id))
    .map((member) => ({ ...member, visits: 0 }));
  const alike = similarNames(name, left);
  const known = [...alike, ...left.filter((one) => !alike.includes(one))];

  const inviteOnce = async () => {
    const made = link ?? (await makeInvite([name]));
    setLink(made);
    return made;
  };
  const send = () =>
    run(async () => {
      const invite = await inviteOnce();
      await Share.share({
        message: `Share scores with me in TasteDiary. It needs the newest version: ${invite}`,
      });
    });
  const show = () =>
    run(async () => {
      await inviteOnce();
      setIsShowing(true);
    });
  const askToStop = () =>
    confirm(
      "Stop unused invites?",
      "Nobody can say yes to them any more, or to requests that wait for an answer. You can make new ones.",
      "Stop invites",
      () =>
        run(async () => {
          await stopInvites();
          setLink(undefined);
          setIsShowing(false);
        }),
    );

  return (
    <Sheet title={`Share scores with ${name}`} onClose={onClose}>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {known.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" weight={600} size={17}>
            {`Is ${name} in your lists?`}
          </Text>
          {known.map((person) => {
            const shared = lists.filter((list) =>
              list.people.some((one) => one.id === person.id && one.joined),
            );
            const more = shared.length - 1;
            return (
              <View key={person.id} style={styles.row}>
                <Face name={person.name} photo={facePhoto(person)} size={42} />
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
                    tone="float"
                    height={44}
                    disabled={busy}
                    onPress={() => run(async () => void (await askToShare(person.id, [name])))}
                  />
                )}
              </View>
            );
          })}
        </View>
      ) : null}
      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" weight={600} size={17}>
          {`${known.length > 0 ? "Or let" : "Let"} ${name} scan a code, or send an invite`}
        </Text>
        {isShowing && link ? (
          <View style={{ alignItems: "center" }}>
            <CodeToScan link={link} label={`A code for ${name} to scan`} size={220} />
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
      {links > 0 ? (
        <View>
          <Text size={14} colour={colours.muted}>
            {links === 1
              ? "1 invite hasn’t been used yet."
              : `${links} invites haven’t been used yet.`}
          </Text>
          <TextButton label="Stop unused invites" onPress={askToStop} />
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
  button: { borderRadius: 18 },
});
