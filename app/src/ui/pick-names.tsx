import { useState } from "react";
import { View } from "react-native";
import type { Person } from "../places";
import { Button } from "./button";
import { InvitationPage } from "./invitation-page";
import { NameRow, tapped } from "./name-row";

/** Which names in your diary are one person. Only those that are alike, the closest ticked already. */
export function PickNames({
  name,
  people,
  busy,
  problem,
  onDone,
  onNone,
  onBack,
}: {
  name: string;
  people: Person[];
  busy: boolean;
  problem?: string;
  onDone: (names: string[]) => void;
  onNone: () => void;
  onBack: () => void;
}) {
  const [picked, setPicked] = useState(() => people.slice(0, 1).map((one) => one.name));
  return (
    <InvitationPage
      title={`Which of these are ${name}?`}
      text={`Pick every name you’ve used for this ${name}. They’ll show as one person.`}
      problem={problem}
      no={{ label: "Not now", onPress: onBack }}
      more={
        <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
          {people.map((one) => (
            <NameRow
              key={one.name}
              person={one}
              isPicked={picked.includes(one.name)}
              onPress={() => setPicked(tapped(picked, one.name))}
            />
          ))}
        </View>
      }
    >
      <Button
        label={busy ? "One moment…" : "Done"}
        disabled={busy || picked.length === 0}
        onPress={() => onDone(picked)}
        style={{ borderRadius: 18 }}
      />
      <Button
        label="None of these"
        tone="card"
        disabled={busy}
        onPress={onNone}
        style={{ borderRadius: 18 }}
      />
    </InvitationPage>
  );
}
