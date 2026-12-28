type Spot = { longitude: number; latitude: number };

/** "The Café & Bar" and "cafe and bar" are the same name. */
export const plainName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the (?=.)/, "");

/** Close enough over a few kilometres. */
export function metresBetween(a: Spot, b: Spot) {
  const metresPerDegree = 111_195;
  const squeeze = Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(
    (a.latitude - b.latitude) * metresPerDegree,
    (a.longitude - b.longitude) * metresPerDegree * squeeze,
  );
}
