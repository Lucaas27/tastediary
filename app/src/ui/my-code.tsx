import { ScanLine } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { useProfile } from "../account";
import { refreshSharing, useSharing } from "../sharing";
import { useTheme } from "../theme";
import { Button } from "./button";
import { CodeToScan } from "./code-to-scan";
import { ScanCode } from "./scan-code";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** How often to look for a request while someone may be scanning the code. */
const lookEvery = 4000;

/** Your own account code, to show or read out, and the way to scan someone else's. */
export function MyCodeSheet({
  onCode,
  onClose,
}: {
  /** Someone else's, that was scanned. */
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const code = useProfile()?.code;
  const [isScanning, setIsScanning] = useState(false);
  const { requests } = useSharing();
  const before = useRef(requests);
  useEffect(() => {
    const looking = setInterval(() => void refreshSharing().catch(() => undefined), lookEvery);
    return () => clearInterval(looking);
  }, []);
  // Their request is at the top of the page under this one.
  useEffect(() => {
    const isNew = requests.find(({ id }) => !before.current.some((one) => one.id === id));
    before.current = requests;
    if (!isNew) return;
    AccessibilityInfo.announceForAccessibility(`${isNew.name} wants to share a table with you`);
    onClose();
  }, [requests, onClose]);
  return (
    <Sheet
      title="Your code"
      about="Someone who scans or types it can ask to share a table. They see nothing of yours until you say yes."
      onClose={onClose}
      footer={
        <Button
          label="Scan someone’s code"
          icon={ScanLine}
          onPress={() => setIsScanning(true)}
          style={{ borderRadius: 18 }}
        />
      }
    >
      {code ? (
        <View style={{ alignItems: "center", gap: 14, paddingVertical: 6 }}>
          <CodeToScan text={code} label="Your account code, to scan" size={220} />
          <Text weight={600} size={28} selectable accessibilityLabel={`Your account code, ${code}`}>
            {code}
          </Text>
        </View>
      ) : (
        <Text colour={colours.muted}>
          Your code isn’t here yet. Try again when you have signal.
        </Text>
      )}
      {isScanning ? <ScanCode onCode={onCode} onClose={() => setIsScanning(false)} /> : null}
    </Sheet>
  );
}
