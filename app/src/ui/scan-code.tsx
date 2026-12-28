import { CameraView, useCameraPermissions } from "expo-camera";
import { useRouter } from "expo-router";
import { X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Linking, Modal, StyleSheet, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { scanned } from "../account-code";
import { onPicture } from "../theme";
import { Button } from "./button";
import { PictureButton } from "./rim";
import { Text } from "./text";

type Props = { onCode: (code: string) => void; onClose: () => void };

/** Reads someone's QR code with the camera. It takes no picture, and nothing leaves the phone. */
export function ScanCode(props: Props) {
  return (
    <Modal animationType="slide" onRequestClose={props.onClose}>
      <SafeAreaProvider>
        <Scanner {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

function Scanner({ onCode, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [permission, ask] = useCameraPermissions();
  const [isOther, setIsOther] = useState(false);
  // The camera sees the same code many times a second.
  const isDone = useRef(false);
  const mustAsk = permission !== null && !permission.granted && permission.canAskAgain;
  useEffect(() => {
    if (mustAsk) void ask();
  }, [mustAsk, ask]);
  const read = (text: string) => {
    if (isDone.current) return;
    const found = scanned(text);
    if (!found) return setIsOther(true);
    isDone.current = true;
    if (found.code) return onCode(found.code);
    onClose();
    router.push({ pathname: "/together", params: { code: found.invite } });
  };
  const isOff = permission !== null && !permission.granted && !permission.canAskAgain;
  return (
    <View style={styles.page}>
      {permission?.granted ? (
        <CameraView
          testID="scanner"
          style={StyleSheet.absoluteFill}
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => read(data)}
        />
      ) : null}
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton label="Close" onPress={onClose}>
          <X size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
      <View style={[styles.words, { paddingBottom: Math.max(insets.bottom, 20) }]}>
        <Text accessibilityLiveRegion="polite" weight={600} colour="#FFFFFF" style={styles.line}>
          {isOff
            ? "TasteDiary can’t use the camera. You can turn it on in Settings, or type the code instead."
            : isOther
              ? "That isn’t a TasteDiary account code. Theirs is behind the code button on Your table."
              : "Point the camera at their code. It’s behind the code button on Your table."}
        </Text>
        {isOff ? (
          <Button
            label="Open Settings"
            onPress={() => void Linking.openSettings()}
            style={{ borderRadius: 18 }}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Black around the camera's picture, in light mode too.
  page: { flex: 1, backgroundColor: "#000000", justifyContent: "flex-end" },
  words: { padding: 20, gap: 14, backgroundColor: "rgba(0, 0, 0, 0.6)" },
  line: { textAlign: "center", lineHeight: 24 },
});
