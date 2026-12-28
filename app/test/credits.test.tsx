import { screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { credits } from "../../place-data/src/credits";

it("says what we changed in the places in the same words as the place files", async () => {
  await renderRouter("./src/app", { initialUrl: "/credits" });
  const changes = credits.changes.replace("TasteDiary ", "TasteDiary changed this data: it ");
  expect(await screen.findByText(changes)).toBeOnTheScreen();
});
