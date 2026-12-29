import { Alert, Linking } from "react-native";
import { dismissBrowser, openBrowserAsync, WebBrowserPresentationStyle } from "expo-web-browser";
import type { PlaceInfo } from "./places";

const cannotOpen = (what: string) =>
  Alert.alert("That didn’t work", `${what} couldn’t be opened. Try again in a while.`);

/** Opens a web page over the app, so that nobody is sent away from it. Closing it leads back here. */
export const openPage = (address: string) =>
  openBrowserAsync(address, { presentationStyle: WebBrowserPresentationStyle.PAGE_SHEET }).catch(
    () => cannotOpen("The page"),
  );

/** Closes the web page over the app, if there is one. */
export const closePage = () =>
  dismissBrowser().then(
    () => undefined,
    () => undefined,
  );

/** Hands over to another app that someone asked for, such as a map, and says so if it can't. */
export const openApp = (address: string, what: string) =>
  Linking.openURL(address).catch(() => cannotOpen(what));

/** Google Maps if it's on the phone, and Apple Maps if not. */
export async function openInMaps({ name, address, position }: PlaceInfo) {
  const spot = position && `${position.latitude},${position.longitude}`;
  // The phone answers only for the apps named in `app.json`.
  const hasGoogle = await Linking.canOpenURL("comgooglemaps://").catch(() => false);
  if (hasGoogle) {
    // The address tells branches of a chain apart. The position only says where to look.
    const query = encodeURIComponent([name, address].filter(Boolean).join(", "));
    const near = spot ? `&center=${spot}&zoom=17` : "";
    await openApp(`comgooglemaps://?q=${query}${near}`, "The map");
    return;
  }
  // With a position, Apple Maps puts a pin there with this name. Without one, it searches.
  const pin = spot ? `&ll=${spot}` : "";
  await openApp(`https://maps.apple.com/?q=${encodeURIComponent(name)}${pin}`, "The map");
}
