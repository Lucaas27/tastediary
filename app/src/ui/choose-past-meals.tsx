import { useRouter } from "expo-router";
import { Image as ImageIcon } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { leavePicked, mostPicked, type PickedPhoto, pickedFrom } from "../past-meals";
import { clearOriginals } from "../photos";
import { useTheme } from "../theme";
import { Button } from "./button";
import { openLibrary, PhotoProblem } from "./photo-picker";
import { Text } from "./text";

/** Opens the photo library for many photos at once. `onPicked` isn't called when none were picked. */
export function usePickPastMeals(onPicked: (picked: PickedPhoto[]) => void) {
  const [isPicking, setIsPicking] = useState(false);
  const [problem, setProblem] = useState<"failed">();
  const pick = async () => {
    setProblem(undefined);
    setIsPicking(true);
    try {
      const { assets } = await openLibrary(mostPicked);
      if (assets && assets.length > 0) onPicked(pickedFrom(assets));
    } catch (error) {
      console.error(error);
      clearOriginals();
      setProblem("failed");
    } finally {
      setIsPicking(false);
    }
  };
  return { pick, isPicking, problem };
}

/** Fills an empty diary from photos. After the first visit, "From photos" on the form does the same. */
export function ChoosePastMeals() {
  const { colours } = useTheme();
  const router = useRouter();
  const { pick, isPicking, problem } = usePickPastMeals((picked) => {
    leavePicked(picked);
    router.push("/past-meals");
  });
  return (
    <View style={styles.all}>
      <Text accessibilityRole="header" weight={600} size={24} style={styles.centred}>
        Your photos remember
      </Text>
      <Text colour={colours.muted} style={[styles.centred, { lineHeight: 23 }]}>
        Pick photos of meals you’ve had. TasteDiary sorts them by day and place, and you add the
        scores.
      </Text>
      <Button
        label="Choose past meals"
        icon={ImageIcon}
        disabled={isPicking}
        onPress={() => void pick()}
        style={styles.button}
      />
      <PhotoProblem problem={problem} />
      <Text size={14} colour={colours.muted} style={styles.centred}>
        Tip: search your photos for “food”.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 20, gap: 10 },
  centred: { textAlign: "center" },
  button: { borderRadius: 18, marginVertical: 8 },
});
