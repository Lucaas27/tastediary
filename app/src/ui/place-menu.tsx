import { Ellipsis } from "lucide-react-native";
import { useProfile } from "../account";
import { isLovedPlace, stopSuggesting } from "../been-a-while";
import type { Place } from "../places";
import { hideScore, useSharing } from "../sharing";
import { onPicture } from "../theme";
import { type Choice, useChoices } from "./dots";
import { PictureButton } from "./rim";
import { useWork } from "./work";

/** The three dots on the page of a place you've been to. No button when there is nothing to choose. */
export function usePlaceMenu(place: Place) {
  const { id, name, overtureId, isNotSuggested = false } = place;
  const isSignedIn = useProfile() !== undefined;
  const choose = useChoices();
  const { busy, problem, run } = useWork();
  const { hidden } = useSharing();
  const choices: Choice[] = [];
  // Keeps your average for a place to yourself. Only for real places, because the people you share
  // scores with never see one you added by hand.
  const canHide = isSignedIn && overtureId !== undefined;
  const isHidden = canHide && hidden.includes(overtureId);
  if (canHide) {
    choices.push({
      text: isHidden ? "Show my score" : "Hide my score",
      onPress: () => run(async () => void (await hideScore(overtureId, !isHidden))),
    });
  }
  // Any other place is never suggested anyway.
  if (isLovedPlace(place)) {
    choices.push({
      text: isNotSuggested ? "Suggest this place again" : "Stop suggesting this place",
      onPress: () => run(async () => stopSuggesting(id, !isNotSuggested)),
    });
  }
  if (choices.length === 0) return { isHidden };
  return {
    isHidden,
    problem,
    button: busy ? null : (
      <PictureButton label={`More about ${name}`} onPress={() => choose(choices)}>
        <Ellipsis size={22} color={onPicture.ink} />
      </PictureButton>
    ),
  };
}
