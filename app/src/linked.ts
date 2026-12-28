import { useSyncExternalStore } from "react";
import { ask, keep, recall, subscribe } from "./lists";

// Which names in your diary are someone's account, because you said so. It is a note to yourself: nobody
// is asked or told, and nothing that decides what anyone sees reads it. The phone keeps it first and then
// sends it to the account, so that it works without signal and is there on the next phone. See
// `docs/adr/2026-12-28-a-name-can-stand-for-an-account.md`.

/** `isUnsent` until the server has it. Without names, it was undone. */
type Link = { id: string; names: string[]; isUnsent?: boolean };

const path = "/sharing/linked";
const none: Link[] = [];

export const readLinks = () => recall<Link[]>(path) ?? none;
export const useLinks = () => useSyncExternalStore(subscribe, readLinks);
export const linkedNames = (id: string) => readLinks().find((one) => one.id === id)?.names ?? [];

/** Counts every change here, so that an answer from before one never undoes it. */
let changes = 0;
function put(link: Link) {
  changes += 1;
  keep(path, [...readLinks().filter(({ id }) => id !== link.id), link] satisfies Link[]);
}

/** Says which names are this account's, or none to undo it. It works at once. */
export function linkNames(id: string, names: string[]) {
  if (JSON.stringify(names) === JSON.stringify(linkedNames(id))) return;
  put({ id, names, isUnsent: true });
  void sendLinks();
}

const toText = ({ id, names }: Link) => JSON.stringify([id, names]);
let isSending = false;
/** Sends what the server doesn't have. What fails is tried again when the app next asks who shares. */
async function sendLinks() {
  if (isSending) return;
  isSending = true;
  // Each goes once here, whatever happens to the list meanwhile, so that this always ends.
  const sent = new Set<string>();
  try {
    for (;;) {
      const link = readLinks().find((one) => one.isUnsent && !sent.has(toText(one)));
      if (!link) return;
      sent.add(toText(link));
      await ask("PUT", `${path}/${encodeURIComponent(link.id)}`, { names: link.names });
      // It may have changed while this was on its way.
      if (readLinks().some((one) => toText(one) === toText(link)))
        put({ id: link.id, names: link.names });
    }
  } catch {
    // Without signal, or a server from before this. The phone still has it.
  } finally {
    isSending = false;
  }
}

/**
 * Call this before asking the server, and what it gives with the answer. It takes what the server has,
 * except where this phone knows better. An older server says nothing of it.
 */
export function listenForLinks() {
  const before = changes;
  return (links: Omit<Link, "isUnsent">[] | undefined) => {
    if (links && before === changes) hearLinks(links);
  };
}

function hearLinks(links: Omit<Link, "isUnsent">[]) {
  const unsent = readLinks().filter(({ isUnsent }) => isUnsent);
  const next = [...links.filter(({ id }) => !unsent.some((one) => one.id === id)), ...unsent];
  if (JSON.stringify(next) !== JSON.stringify(readLinks())) keep(path, next satisfies Link[]);
  if (unsent.length > 0) void sendLinks();
}

/** Someone who was blocked is only a name again. The server lets go of it by itself. */
export function forgetLink(id: string) {
  if (!readLinks().some((one) => one.id === id)) return;
  changes += 1;
  keep(path, readLinks().filter((one) => one.id !== id) satisfies Link[]);
}
