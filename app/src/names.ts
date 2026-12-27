/** What decides whether two names are the same. */
export function plainName(name: string) {
  return name.trim().toLocaleLowerCase("en-GB");
}

export const sameName = (a: string, b: string) => plainName(a) === plainName(b);

/** Each name once, as it was first written. */
export const eachName = (names: string[]) =>
  names.filter((name, index) => names.findIndex((other) => sameName(other, name)) === index);
