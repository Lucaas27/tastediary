import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";
import { eachName, sameName } from "../names";
import { calledNow, pageOf, useEveryone } from "../people";
import { listed } from "../places";
import { useSharing } from "../sharing";
import { useTheme } from "../theme";
import { PersonRow } from "./person-row";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Who was there on a visit. A tap opens their page, or asks whose when there were several. */
export function WhoWith({ people }: { people: string[] }) {
  const { colours } = useTheme();
  const router = useRouter();
  const [isAsking, setIsAsking] = useState(false);
  const sharers = useSharing().people;
  const names = eachName(people.map((name) => calledNow(name, sharers)));
  const close = () => setIsAsking(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={
          names.length === 1 ? "Shows your visits together" : "Asks whose visits to show"
        }
        accessibilityLabel={`With ${listed(names)}`}
        onPress={() => (names.length === 1 ? router.push(pageOf(names[0]!)) : setIsAsking(true))}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: "center",
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Text size={15} colour={colours.muted}>
          With{" "}
          <Text size={15} weight={600} colour={colours.accent}>
            {listed(names)}
          </Text>
        </Text>
      </Pressable>
      {isAsking ? (
        <Sheet title="Who was there" onClose={close}>
          <Everyone names={names} onPress={close} />
        </Sheet>
      ) : null}
    </>
  );
}

/** Only once asked for, because counting everyone's visits takes a moment, and a place has many of these. */
function Everyone({ names, onPress }: { names: string[]; onPress: () => void }) {
  const known = useEveryone();
  return names.map((name) => (
    <PersonRow
      key={name}
      person={known.find((one) => sameName(one.name, name)) ?? { name, visits: 1 }}
      onPress={onPress}
    />
  ));
}
