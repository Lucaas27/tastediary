import { View } from "react-native";
import { facePhoto } from "../lists";
import type { Known } from "../people";
import { countOf } from "../places";
import type { AccountHere } from "../table-people";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Face } from "./face";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Asks whether an account is someone in the diary. Two people can have one name, so it is never assumed. */
export function IsThis({
  person,
  here: { account, about, isSharer },
  busy,
  problem,
  onYes,
  onNo,
  onClose,
}: {
  person: Known;
  here: AccountHere;
  busy: boolean;
  problem?: string;
  onYes: () => void;
  onNo: () => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const { name, visits } = person;
  return (
    <Sheet title={`Is this ${name}?`} onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Face name={account.name} photo={facePhoto(account)} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={17}>
            {account.name}
          </Text>
          <Text size={14} colour={colours.muted}>
            {[about, account.code && `Account code ${account.code}`].filter(Boolean).join(". ")}
          </Text>
        </View>
      </View>
      <Text colour={colours.muted} style={{ lineHeight: 24 }}>
        {`Your diary has ${countOf(visits, "visit")} with ${name}. If this is ${name}, ${visits === 1 ? "that visit shows" : "those visits show"} as theirs. Only you see that, and nobody is told.${isSharer ? "" : " It shares nothing."}`}
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <Button
        label={`Yes, that’s ${name}`}
        disabled={busy}
        onPress={onYes}
        style={{ borderRadius: 18 }}
      />
      <Button
        label="No, someone else"
        tone="card"
        disabled={busy}
        onPress={onNo}
        style={{ borderRadius: 18 }}
      />
    </Sheet>
  );
}
