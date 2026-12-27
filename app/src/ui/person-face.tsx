import { facePhoto } from "../lists";
import type { Known } from "../people";
import { Face } from "./face";
import { Initial } from "./initial";

/** Someone on your visits: their photo if you share scores and they have one, or their first letter. */
export function PersonFace({ person, size }: { person: Known; size: number }) {
  const photo = person.sharer && facePhoto(person.sharer);
  return photo ? (
    <Face name={person.name} photo={photo} size={size} />
  ) : (
    <Initial name={person.name} size={size} />
  );
}
