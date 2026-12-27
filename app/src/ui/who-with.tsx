import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";
import { eachName, sameName } from "../names";
import { listed, usePeople } from "../places";
import { useTheme } from "../theme";
import { PersonRow } from "./person-row";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Who was there on a visit. A tap opens their page, or asks whose when there were several. */
export function WhoWith({ people }: { people: string[] }) {
  const { colours } = useTheme();
  const router = useRouter();
  const known = usePeople();
  const [isAsking, setIsAsking] = useState(false);
  const names = eachName(people);
  const close = () => setIsAsking(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Shows your visits together"
        accessibilityLabel={`With ${listed(names)}`}
        onPress={() =>
          names.length === 1
            ? router.push({ pathname: "/with", params: { name: names[0]! } })
            : setIsAsking(true)
        }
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
          {names.map((name) => (
            <PersonRow
              key={name}
              person={known.find((one) => sameName(one.name, name)) ?? { name, visits: 1 }}
              onPress={close}
            />
          ))}
        </Sheet>
      ) : null}
    </>
  );
}
