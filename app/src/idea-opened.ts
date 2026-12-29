import { noteOpened } from "./uk-places";
import type { Idea } from "./where-to-eat";

/** The idea whose page is open, and why it was one. Its page can't be opened from outside the app. */
export type OpenedIdea = { idea: Pick<Idea, "place" | "score" | "shared">; reason: string };

let last: OpenedIdea | undefined;
export const readIdea = () => last;
export function openIdea(opened: OpenedIdea) {
  last = opened;
  // So that a visit can start from it, wherever the map has been since.
  noteOpened(opened.idea.place);
}
