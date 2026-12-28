import { facePhoto } from "../lists";
import { type Known, sharerCalled, useNamed } from "../people";
import { Face } from "./face";
import { Initial } from "./initial";

/** Someone on your visits: their photo if the phone knows their account and they have one, or their first letter. */
export function PersonFace({ person, size }: { person: Known; size: number }) {
  const photo = person.sharer && facePhoto(person.sharer);
  return photo ? (
    <Face name={person.name} photo={photo} size={size} />
  ) : (
    <Initial name={person.name} size={size} />
  );
}

/** The same for a name as it was typed. */
export function NameFace({ name, size }: { name: string; size: number }) {
  const sharer = sharerCalled(name, useNamed());
  return <PersonFace person={{ name, visits: 0, sharer }} size={size} />;
}
