import type { Plate } from "./taste";

/** With more, the plates would be too small to tell apart. */
export const mostPlates = 8;

export type Laid = { x: number; y: number; radius: number };

const between = 7;

/**
 * Where each plate goes on a table this wide: the first in the middle, and each of the others as close
 * to it as there is room. A plate is bigger the more you went.
 */
export function layTable(plates: Pick<Plate, "visits">[], width: number) {
  const visits = plates.map((plate) => plate.visits);
  const [least, most] = [Math.min(...visits), Math.max(...visits)];
  const wanted = visits.map((times) =>
    most === least ? 52 : 40 + 32 * Math.sqrt((times - least) / (most - least)),
  );
  // Many big plates would fill the whole screen.
  const area = wanted.reduce((sum, radius) => sum + Math.PI * radius ** 2, 0);
  const smaller = Math.min(1, Math.sqrt((0.6 * width * 330) / area));
  const laid: Laid[] = [];
  for (const radius of wanted.map((one) => one * smaller)) {
    laid.push(closest(laid, radius, width));
  }
  const top = Math.min(...laid.map(({ y, radius }) => y - radius));
  const left = Math.min(...laid.map(({ x, radius }) => x - radius));
  const right = Math.max(...laid.map(({ x, radius }) => x + radius));
  return {
    height: Math.max(...laid.map(({ y, radius }) => y + radius)) - top,
    plates: laid.map(({ x, y, radius }) => ({
      x: x - left + (width - (right - left)) / 2,
      y: y - top,
      radius,
    })),
  };
}

function closest(laid: Laid[], radius: number, width: number): Laid {
  if (laid.length === 0) return { x: 0, y: 0, radius };
  const left = Math.min(...laid.map((plate) => plate.x - plate.radius));
  const right = Math.max(...laid.map((plate) => plate.x + plate.radius));
  let best: (Laid & { away: number }) | undefined;
  for (const beside of laid) {
    const reach = beside.radius + radius + between;
    // Starting a little off level, so that the plates don't stand in rows.
    for (let turn = 25; turn < 385; turn += 6) {
      const angle = (turn * Math.PI) / 180;
      const x = beside.x + reach * Math.cos(angle);
      const y = beside.y + reach * Math.sin(angle);
      if (Math.max(right, x + radius) - Math.min(left, x - radius) > width) continue;
      const isFree = laid.every(
        (other) => Math.hypot(other.x - x, other.y - y) > other.radius + radius + between - 0.01,
      );
      // Wider before taller, as a table is.
      const away = Math.hypot(x, y * 1.35);
      if (isFree && (!best || away < best.away)) best = { x, y, radius, away };
    }
  }
  // Below them all there is always room.
  return best ?? { x: 0, y: Math.max(...laid.map((one) => one.y + one.radius)) + radius, radius };
}
