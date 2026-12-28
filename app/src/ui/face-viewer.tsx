import { useState } from "react";
import type { ImageURISource } from "react-native";
import { PhotoViewer } from "./photo-viewer";

/** Shows the picture on a profile large. There is nothing to open for someone who has none. */
export function useFaceViewer(name: string, photo?: ImageURISource) {
  const [isOpen, setIsOpen] = useState(false);
  const shot = { id: "face", photo: photo?.uri ?? "" };
  return {
    onFace: photo ? () => setIsOpen(true) : undefined,
    faceLabel: `${name}’s photo`,
    viewer:
      photo && isOpen ? (
        <PhotoViewer
          sourceOf={() => photo}
          shots={[shot]}
          first={shot}
          title={name}
          captionOf={() => "Profile photo"}
          onClose={() => setIsOpen(false)}
        />
      ) : null,
  };
}
