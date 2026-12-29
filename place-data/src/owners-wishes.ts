/**
 * What the owners of websites asked us, by site, without "www.". https://tastediary.app/bot promises it.
 * This file is public, so never write who asked. A site that shares its name with others, such as one on
 * Facebook, can't be here.
 */
export type Wish =
  /** None of our links for its places, and the check never opens it. */
  | "no links"
  /** The right address of its website or its menu, for every place of that site. */
  | { website?: string; menu?: string };

export const ownersWishes: Record<string, Wish> = {};
