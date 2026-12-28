import { Ellipsis } from "lucide-react-native";
import { useState } from "react";
import { block, leaveBehind } from "../safety";
import { sharesMeals, useSharing } from "../sharing";
import { onPicture } from "../theme";
import { useConfirm } from "./confirm";
import { type Choice, useChoices } from "./dots";
import { ReportSheet } from "./report-sheet";
import { PictureButton } from "./rim";
import { useWork } from "./work";

/** What is on someone's page for reporting and blocking them. `onLeft` runs once they are gone. */
export function useReportOrBlock(
  id: string,
  name: string,
  onLeft: () => void,
  /** What else the button offers, first. The button is then called "More about". */
  others: Choice[] = [],
) {
  const sharer = useSharing().people.find((one) => one.id === id);
  const choose = useChoices();
  const confirm = useConfirm();
  const { busy, problem, run } = useWork();
  const [isReporting, setIsReporting] = useState(false);
  const leave = async () => {
    await leaveBehind(id);
    onLeft();
  };
  const askToBlock = () =>
    confirm(
      `Block ${name}?`,
      `You won’t see each other’s lists, visits, scores or comments anywhere in TasteDiary.\n\n${name} leaves your lists, and you leave ${name}’s.${sharer ? (sharesMeals(sharer) ? " You leave each other’s table." : " You stop sharing scores.") : ""} Unblocking doesn’t undo that.`,
      "Block",
      () =>
        run(async () => {
          await block(id);
          await leave();
        }),
    );
  const open = () =>
    choose([
      ...others,
      { text: `Report ${name}`, onPress: () => setIsReporting(true) },
      { text: `Block ${name}`, isDestructive: true, onPress: askToBlock },
    ]);
  return {
    problem,
    /** For a page that has a button of its own. */
    open,
    button: busy ? null : (
      <PictureButton
        label={others.length > 0 ? `More about ${name}` : `Report or block ${name}`}
        onPress={open}
      >
        <Ellipsis size={22} color={onPicture.ink} />
      </PictureButton>
    ),
    sheet: isReporting ? (
      <ReportSheet
        title={`Report ${name}`}
        name={name}
        what={{ personId: id }}
        onClose={() => setIsReporting(false)}
        onSent={(isBlocked) => {
          setIsReporting(false);
          if (isBlocked) run(leave);
        }}
      />
    ) : null,
  };
}
