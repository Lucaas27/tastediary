import { Ellipsis } from "lucide-react-native";
import { useState } from "react";
import { block, leaveBehind } from "../safety";
import { onPicture } from "../theme";
import { useConfirm } from "./confirm";
import { useChoices } from "./dots";
import { ReportSheet } from "./report-sheet";
import { PictureButton } from "./rim";
import { useWork } from "./work";

/** What is on someone's page for reporting and blocking them. `onLeft` runs once they are gone. */
export function useReportOrBlock(id: string, name: string, onLeft: () => void) {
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
      `You won’t see each other’s lists, visits, scores or comments anywhere in TasteDiary.\n\n${name} leaves your lists, and you leave ${name}’s. You stop sharing scores. Unblocking doesn’t undo that.`,
      "Block",
      () =>
        run(async () => {
          await block(id);
          await leave();
        }),
    );
  return {
    problem,
    button: busy ? null : (
      <PictureButton
        label={`Report or block ${name}`}
        onPress={() =>
          choose([
            { text: `Report ${name}`, onPress: () => setIsReporting(true) },
            { text: `Block ${name}`, isDestructive: true, onPress: askToBlock },
          ])
        }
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
