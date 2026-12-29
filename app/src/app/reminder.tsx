import { useRouter } from "expo-router";
import { Image as ImageIcon } from "lucide-react-native";
import { View } from "react-native";
import { question } from "../reminder-alerts";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { TextButton } from "../ui/place-search";
import { Sheet } from "../ui/sheet";

/**
 * What a tap on the weekly reminder opens. It is a screen, so that it can come up over any other one: an
 * iPhone won't open a sheet from under a screen that is over it.
 */
export default function ReminderScreen() {
  const { colours } = useTheme();
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <Sheet
      title={question}
      about="Your photos can say which day it was, and which places are near."
      onClose={close}
      // The form takes this screen's place, and both go together.
      onLeave={() => undefined}
    >
      <Button
        label="Choose photos"
        icon={ImageIcon}
        height={52}
        style={{ borderRadius: 16 }}
        onPress={() => router.replace({ pathname: "/log", params: { photos: "yes" } })}
      />
      <Button
        label="Log without a photo"
        tone="card"
        height={52}
        style={{ borderRadius: 16, backgroundColor: colours.saucer }}
        onPress={() => router.replace("/log")}
      />
      <View style={{ alignItems: "center" }}>
        <TextButton label="Nothing this week" onPress={close} />
      </View>
    </Sheet>
  );
}
