import { type Href, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { facePhoto, peopleYouKnow, useLists } from "../lists";
import { pageOf, useEveryone } from "../people";
import { nameOnPhone, useSharing } from "../sharing";
import { Face } from "./face";
import { Initial } from "./initial";
import { Text } from "./text";

/** Names on your visits only fill what is left of this many. The search finds the rest of those. */
const mostShown = 12;

type Shown = { key: string; name: string; face: ReactNode; href: Href };

/**
 * Everyone you eat with or share something with, each once: those you share scores with, those in your
 * lists, then the names most often on your visits. Undefined when there is nobody.
 */
export function usePeopleShown() {
  const { lists } = useLists();
  const sharers = useSharing().people;
  const everyone = useEveryone();
  const accounts: Shown[] = [
    ...sharers.map((sharer) => ({
      key: sharer.id,
      name: nameOnPhone(sharer),
      face: <Face name={nameOnPhone(sharer)} photo={facePhoto(sharer)} size={56} />,
      href: pageOf(nameOnPhone(sharer), sharer.id),
    })),
    ...peopleYouKnow("", { lists })
      .filter(({ id }) => !sharers.some((one) => one.id === id))
      .map((member) => ({
        key: member.id,
        name: member.name,
        face: <Face name={member.name} photo={facePhoto(member)} size={56} />,
        href: { pathname: "/person/[id]", params: { id: member.id } } as const,
      })),
  ];
  const all = [
    ...accounts,
    ...everyone
      .filter(({ sharer }) => !sharer)
      .sort((a, b) => b.visits - a.visits)
      .slice(0, Math.max(0, mostShown - accounts.length))
      .map(({ name }) => ({
        key: `name ${name}`,
        name,
        face: <Initial name={name} size={56} />,
        href: pageOf(name),
      })),
  ];
  return all.length > 0 ? all : undefined;
}

export function PeopleShown({
  people,
}: {
  people: NonNullable<ReturnType<typeof usePeopleShown>>;
}) {
  const router = useRouter();
  return (
    <View style={styles.people}>
      {people.map(({ key, name, face, href }) => (
        <Pressable
          key={key}
          testID="person"
          accessibilityRole="button"
          accessibilityLabel={name}
          accessibilityHint="Opens their page"
          onPress={() => router.push(href)}
          style={({ pressed }) => [styles.person, { opacity: pressed ? 0.8 : 1 }]}
        >
          {face}
          <Text size={14} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {name}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  people: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  person: { width: 64, alignItems: "center", gap: 6 },
});
