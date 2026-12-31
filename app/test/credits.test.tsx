import { fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { openBrowserAsync } from "expo-web-browser";
import { credits } from "../../place-data/src/credits";

it("says what we changed in the places in the same words as the place files", async () => {
  await renderRouter("./src/app", { initialUrl: "/credits" });
  const changes = credits.changes.replace("TasteDiary ", "TasteDiary changed this data: it ");
  expect(await screen.findByText(changes)).toBeOnTheScreen();
});

it("credits the food hygiene register", async () => {
  await renderRouter("./src/app", { initialUrl: "/credits" });
  expect(
    await screen.findByText(
      "Contains public sector information licensed under the Open Government Licence v3.0.",
    ),
  ).toBeOnTheScreen();
  await fireEvent.press(
    screen.getByRole("link", { name: "Open Government Licence 3.0, for food hygiene data" }),
  );
  expect(openBrowserAsync).toHaveBeenLastCalledWith(
    "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    expect.anything(),
  );
});
