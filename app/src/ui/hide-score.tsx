import { Ellipsis } from "lucide-react-native";
import { useProfile } from "../account";
import type { PlaceInfo } from "../places";
import { hideScore, useSharing } from "../sharing";
import { onPicture } from "../theme";
import { useChoices } from "./dots";
import { PictureButton } from "./rim";
import { useWork } from "./work";

/**
 * Keeps your average for a place to yourself. Only for real places, because the people you share scores
 * with never see one you added by hand.
 */
export function useHideScore({ name, overtureId }: PlaceInfo) {
  const isSignedIn = useProfile() !== undefined;
  const choose = useChoices();
  const { busy, problem, run } = useWork();
  const isHidden = useSharing().hidden.some((id) => id === overtureId);
  if (!isSignedIn || !overtureId) return { isHidden: false };
  return {
    isHidden,
    problem,
    button: busy ? null : (
      <PictureButton
        label={`More about ${name}`}
        onPress={() =>
          choose([
            {
              text: isHidden ? "Show my score" : "Hide my score",
              onPress: () => run(async () => void (await hideScore(overtureId, !isHidden))),
            },
          ])
        }
      >
        <Ellipsis size={22} color={onPicture.ink} />
      </PictureButton>
    ),
  };
}
