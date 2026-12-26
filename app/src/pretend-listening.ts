import type { VisitListener } from "./listening";

// Stands in for the microphone in development, because a simulated iPhone can't listen. It is never in
// a build for people: see `listening.ts`.

type Handler = (event: never) => void;

/** Says each part of `script` in turn, one for each time it listens. They are split by "|". */
export function pretendListener(script: string): VisitListener {
  const visits = script.split("|").map((one) => one.trim());
  const handlers = new Map<string, Set<Handler>>();
  let turn = 0;
  let said = "";
  let timer: ReturnType<typeof setInterval> | undefined;
  return {
    stateAsync: async () => ({ canListen: true, needsDownload: false }),
    downloadAsync: async () => undefined,
    startAsync: async () => {
      const words = (visits[turn++ % visits.length] ?? "").split(" ");
      said = "";
      timer = setInterval(() => {
        const next = words.shift();
        if (next === undefined) return clearInterval(timer);
        said = `${said} ${next}`.trim();
        for (const tell of handlers.get("words") ?? []) tell({ words: said } as never);
      }, 120);
      return "listening";
    },
    stopAsync: async () => {
      clearInterval(timer);
      return [said].filter(Boolean);
    },
    cancelAsync: async () => clearInterval(timer),
    addListener: (name, handler) => {
      const all = handlers.get(name) ?? new Set<Handler>();
      handlers.set(name, all.add(handler as Handler));
      return { remove: () => void all.delete(handler as Handler) };
    },
  };
}
