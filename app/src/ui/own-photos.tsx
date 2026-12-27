import { readStatus } from "../outbox";
import { photoUri } from "../photos";
import { dayName, type Place } from "../places";
import { PhotoViewer } from "./photo-viewer";

/** Your own photos of a place, whole and one at a time. */
export function OwnPhotos({
  place,
  photos,
  first = photos[0]!,
  onClose,
}: {
  place: Place;
  photos: string[];
  /** The one to open on. */
  first?: string;
  onClose: () => void;
}) {
  const visitOf = (photo: string) => place.visits.find((visit) => visit.photos.includes(photo));
  const shotOf = (photo: string) => ({ id: visitOf(photo)?.id ?? "", photo });
  // One that this phone has stopped waiting for has nothing to show.
  const { photosMissing } = readStatus();
  return (
    <PhotoViewer
      sourceOf={({ photo }) => ({ uri: photoUri(photo) })}
      shots={photos.filter((photo) => !photosMissing.has(photo)).map(shotOf)}
      first={shotOf(first)}
      title={place.name}
      captionOf={({ photo }) => {
        const visit = visitOf(photo);
        return visit ? dayName(visit.visitedOn) : "";
      }}
      onClose={onClose}
    />
  );
}
