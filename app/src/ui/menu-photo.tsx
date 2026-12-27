import {
  type ImagePickerOptions,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  UIImagePickerPreferredAssetRepresentationMode as Representation,
} from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { type Menu, readMenu } from "../menu";
import { clearOriginals, deletePhoto, preparePhoto } from "../photos";
import { Button } from "./button";
import { Text } from "./text";

/** Small print needs more detail than a photo that is kept. */
const longestSide = 2600;

const problems = {
  "camera-off": "TasteDiary can’t use the camera. You can turn it on in Settings.",
  "no-words": "No words found in that photo. Try closer, or with more light.",
  failed: "That didn’t work. Try again, or choose another photo.",
};
type Problem = keyof typeof problems;
export type MenuScan = { uri: string; menu: Menu };

/** Takes or chooses a photo of a menu and reads it on the phone. The photo is deleted once it is closed. */
export function useMenuPhoto() {
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [scan, setScan] = useState<MenuScan>();
  const file = useRef<string>(undefined);
  const open = useRef(true);

  const clear = () => {
    if (file.current) deletePhoto(file.current);
    file.current = undefined;
  };
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      if (file.current) deletePhoto(file.current);
    };
  }, []);

  /** Gives what it read too, for a screen that goes straight on. */
  const read = async (from: "camera" | "library"): Promise<Menu | undefined> => {
    setProblem(undefined);
    setReading(true);
    try {
      if (from === "camera" && !(await requestCameraPermissionsAsync()).granted) {
        setProblem("camera-off");
        return undefined;
      }
      const options: ImagePickerOptions = {
        mediaTypes: "images",
        // Skips a needless conversion, because the photo is made again anyway.
        preferredAssetRepresentationMode: Representation.Current,
      };
      const { assets } = await (from === "camera" ? launchCameraAsync : launchImageLibraryAsync)(
        options,
      );
      const original = assets?.[0]?.uri;
      if (!original) return undefined;
      const uri = await preparePhoto(original, longestSide);
      if (!open.current) {
        deletePhoto(uri);
        return undefined;
      }
      file.current = uri;
      const menu = await readMenu(uri);
      if (!open.current) return undefined;
      if (menu.dishes.length > 0) {
        setScan({ uri, menu });
        return menu;
      }
      clear();
      setProblem("no-words");
    } catch (error) {
      console.error(error);
      clear();
      clearOriginals();
      setProblem("failed");
    } finally {
      setReading(false);
    }
    return undefined;
  };
  const close = () => {
    setScan(undefined);
    clear();
  };
  return { reading, problem, scan, read, close };
}

/** Why a menu couldn't be read, and what to do about it. */
export function MenuProblem({ problem }: { problem: Problem | undefined }) {
  if (!problem) return null;
  return (
    <>
      <Text accessibilityRole="alert">{problems[problem]}</Text>
      {problem === "camera-off" ? (
        <Button
          label="Open Settings"
          tone="card"
          height={44}
          style={{ alignSelf: "flex-start" }}
          onPress={() => void Linking.openSettings()}
        />
      ) : null}
    </>
  );
}
