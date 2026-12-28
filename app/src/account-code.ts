import { placesAddress, serverAddress } from "./server";

// What people type or scan to ask someone to their table. The QR code of an account is its code as text and
// nothing else, so it says no more than the code beside it. Only the server knows whose a code is, and it
// never says whether there is anyone.

/** Eight letters and digits, without those that look alike. */
const isCode = /^[2-9A-HJKMNP-TV-Z]{8}$/;

/** A code as the app writes it, such as K7F2-9QD4, or undefined when this can't be one. */
export function codeIn(text: string) {
  const plain = text.replace(/[\s-]/g, "").toUpperCase();
  return isCode.test(plain) ? `${plain.slice(0, 4)}-${plain.slice(4)}` : undefined;
}

/** The secret part of an invite, when this is a link to a table from our own server, at either address. */
function inviteIn(text: string) {
  const link = text.trim();
  const start = [serverAddress, placesAddress]
    .map((one) => `${one}/together#`)
    .find((one) => link.startsWith(one));
  return start && /^[\w-]+$/.exec(link.slice(start.length))?.[0];
}

/** What a scanned QR code holds: an account code, an invite to a table, or neither. */
export function scanned(text: string) {
  const code = codeIn(text);
  if (code) return { code };
  const invite = inviteIn(text);
  return invite ? { invite } : undefined;
}
