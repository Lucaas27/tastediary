import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useProfile } from "../account";
import { type Group, nameOf } from "../list-places";
import { MemberFace } from "./member-face";
import { useProfilePage } from "./profile-link";

/** Someone's face and name, which open their profile unless they are you or `isOff`. */
export function PersonLink({
  personId,
  label,
  isOff = false,
  isOnSheet = false,
  children,
}: {
  personId: string;
  label: string;
  isOff?: boolean;
  /** The profile takes the place of the sheet, or it would open as another one on top. */
  isOnSheet?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const isMe = useProfile()?.id === personId;
  const style = { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 } as const;
  if (isMe || isOff) {
    return (
      <View accessible accessibilityLabel={label} style={style}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens their profile"
      onPress={() => {
        const profile = { pathname: "/person/[id]", params: { id: personId } } as const;
        if (isOnSheet) router.replace(profile);
        else router.push(profile);
      }}
      style={({ pressed }) => [style, { opacity: pressed ? 0.8 : 1 }]}
    >
      {children}
    </Pressable>
  );
}

/** A small face that opens the profile on its own, where the words beside it do something else. */
export function FaceLink({
  group,
  personId,
  size,
  isInRow = false,
}: {
  group: Group;
  personId: string;
  size: number;
  /** What it is in says it to screen readers instead. */
  isInRow?: boolean;
}) {
  const router = useRouter();
  const page = useProfilePage(group)(personId);
  const face = <MemberFace group={group} personId={personId} size={size} />;
  if (!page) return face;
  return (
    <Pressable
      accessible={!isInRow}
      accessibilityRole="button"
      accessibilityLabel={`${nameOf(group, personId)}’s profile`}
      hitSlop={Math.max(0, Math.ceil((44 - size) / 2))}
      onPress={() => router.push(page)}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      {face}
    </Pressable>
  );
}
