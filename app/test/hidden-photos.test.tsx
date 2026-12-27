import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { type HiddenPhoto, refreshAccount, signIn } from "../src/account";
import { changeVisit, reloadPlaces, saveVisit } from "../src/places";
import { db } from "../src/db";
import { type Flagged, setFlagged } from "../src/flagged";
import { signOutAndClear } from "../src/sync";

const said = (what: string) =>
  `We’ve hidden ${what} because it may contain nudity. If we got this wrong, you can ask us to look again.`;
const words = said("a photo from this visit");
let face: HiddenPhoto | null | undefined;
let hidden: (HiddenPhoto & { photo: string })[] | undefined;
let only = false;
let flagged: Flagged[] | undefined;
let sent: { method?: string; path: string; body?: string }[];

beforeEach(() => {
  face = undefined;
  hidden = undefined;
  db.execSync("DELETE FROM visits; DELETE FROM places; DELETE FROM photos;");
  reloadPlaces();
  only = false;
  flagged = undefined;
  sent = [];
  const place = { name: "Tile Street", kind: "Restaurant", overtureId: "t" };
  const photos = ["p.jpg", "q.jpg"];
  const body = { place, visitedOn: "2026-12-01", score: 8, dishes: [], photos };
  const people = ["alex", "sam"].map((id) => ({ id, name: id, photo: null, joined: true }));
  const list = { id: "us", name: "Us", audience: "people", ownerId: "alex", news: 0, people };
  const shared = { addedAt: 5, kind: "visit", body, comments: [], reactions: [] };
  const profile = () => ({
    id: "alex",
    name: "Alex",
    photo: "abc",
    photoHidden: face,
    flaggedPhotos: flagged,
    signIns: ["apple"],
  });
  const answers: Record<string, () => unknown> = {
    "/sign-in/code": () => ({ code: "one-time" }),
    "/sign-in": () => ({ key: "secret-key", profile: profile() }),
    "/me": profile,
    "/lists": () => ({ lists: [list], invitations: [] }),
    "/lists/us/entries": () => ({
      entries: [
        {
          id: "a",
          personId: "alex",
          hiddenPhotos: hidden,
          ...shared,
          ...(only ? { body: { ...body, photos: ["p.jpg"] } } : {}),
        },
        ...(only ? [] : [{ id: "s", personId: "sam", ...shared }]),
      ],
      more: false,
      asOf: 900,
    }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, init) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    if (path === "/contact" || path.startsWith("/photo-checks/")) {
      sent.push({ method: init?.method, path, body: init?.body as string | undefined });
      if (path !== "/contact") {
        if (face) face = { ...face, asked: true };
        hidden = hidden?.map((one) => ({ ...one, asked: true }));
      }
      return new Response(null, { status: 204 });
    }
    if (path === "/sign-out") return new Response(null, { status: 204 });
    if (path === "/me/photo") return new Response(new Uint8Array([1]));
    const answer = answers[path];
    if (!answer) throw new Error("no signal");
    return Response.json(answer());
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const open = async (initialUrl: string) => {
  await act(async () => void (await signIn("apple")));
  await renderRouter("./src/app", { initialUrl });
};
const place = `/list/us/place/${encodeURIComponent("place:t")}`;

const askAboutIt = async () => {
  await fireEvent.press(await screen.findByRole("button", { name: "Ask us to look again" }));
  // They see what is sent, and can add to it.
  expect(await screen.findByLabelText("Message")).toHaveProp(
    "value",
    "Please look at my photo again.\n\nPhoto: f00d",
  );
  await fireEvent.changeText(screen.getByLabelText("Your email"), "alex@example.com");
  await fireEvent.press(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[0]).toMatchObject({ path: "/contact", body: expect.stringContaining("f00d") });
  expect(sent[1]).toMatchObject({ method: "PUT", path: "/photo-checks/f00d/asked" });
  await fireEvent.press(await screen.findByRole("button", { name: "Done" }));
  expect(await screen.findByText("You’ve asked us to look again.")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Ask us to look again" })).toBeNull();
};

it("tells someone beside their photo that it was hidden, and lets them ask us to look again", async () => {
  hidden = [{ id: "f00d", photo: "q.jpg", why: "flagged", asked: false }];
  await open(place);
  expect(await screen.findAllByText(words)).toHaveLength(1);
  // Not even its author sees it.
  expect(screen.getByLabelText("Photo 1 from your visit")).toBeOnTheScreen();
  expect(screen.queryByLabelText("Photo 2 from your visit")).toBeNull();
  await askAboutIt();
});

it("says that we looked again and kept it hidden, with nothing more to ask", async () => {
  const decided = "We looked again at a photo from this visit and decided to keep it hidden";
  hidden = [{ id: "f00d", photo: "q.jpg", why: "flagged", asked: true, decided: true }];
  await open(place);
  expect(await screen.findByText(new RegExp(decided))).toBeOnTheScreen();
  expect(screen.queryByText(words)).toBeNull();
  expect(screen.queryByText("You’ve asked us to look again.")).toBeNull();
  expect(screen.queryByRole("button", { name: "Ask us to look again" })).toBeNull();
});

it("shows the drawing in the list once the only photo was flagged, and still says why", async () => {
  only = true;
  hidden = [{ id: "f00d", photo: "p.jpg", why: "flagged", asked: false }];
  await open(place);
  expect(await screen.findByText(words)).toBeOnTheScreen();
  expect(
    screen.getByTestId("drawing of Restaurant", { includeHiddenElements: true }),
  ).toBeOnTheScreen();
  expect(screen.queryByLabelText("Photo 1 from your visit")).toBeNull();
});

describe("in their own diary", () => {
  const inDiary = () => {
    saveVisit({
      place: { name: "Tile Street", kind: "Restaurant", overtureId: "t" },
      visitedOn: "2026-12-01",
      score: 8,
    } as never);
    const [row] = db.getAllSync<{ id: string; place_id: string }>(
      "SELECT id, place_id FROM visits",
    );
    for (const [position, file] of ["p.jpg", "q.jpg"].entries()) {
      db.runSync("INSERT INTO photos (visit_id, position, file) VALUES (?, ?, ?)", [
        row!.id,
        position,
        file,
      ]);
    }
    reloadPlaces();
    return row!;
  };
  const files = () =>
    db
      .getAllSync<{ file: string }>("SELECT file FROM photos ORDER BY position")
      .map((one) => one.file);

  it("hides it, says so on the visit, and shows it again once it was cleared", async () => {
    const { place_id } = inDiary();
    flagged = [{ id: "f00d", photo: "p.jpg", asked: false }];
    await open(`/place/${place_id}`);
    expect(await screen.findByText(words)).toBeOnTheScreen();
    expect(screen.getByLabelText("Photo 1 from this visit")).toBeOnTheScreen();
    expect(screen.queryByLabelText("Photo 2 from this visit")).toBeNull();

    flagged = [];
    await act(async () => void (await refreshAccount()));
    expect(screen.queryByText(words)).toBeNull();
    expect(screen.getByLabelText("Photo 2 from this visit")).toBeOnTheScreen();
  });

  it("says on the visit that we looked again", async () => {
    const { place_id } = inDiary();
    flagged = [{ id: "f00d", photo: "p.jpg", asked: true, decided: true }];
    await open(`/place/${place_id}`);
    expect(
      await screen.findByText(/^We looked again at a photo from this visit/),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Ask us to look again" })).toBeNull();
  });

  it("shows the drawing when it was the only photo", async () => {
    const { place_id } = inDiary();
    flagged = ["p.jpg", "q.jpg"].map((photo) => ({ id: photo, photo, asked: false }));
    await open(`/place/${place_id}`);
    expect(await screen.findAllByText(words)).toHaveLength(2);
    // On the diary behind it as well.
    expect(
      screen.getAllByTestId("drawing of Restaurant", { includeHiddenElements: true }),
    ).toHaveLength(2);
  });

  it("never loses it when the visit is changed", async () => {
    const { id } = inDiary();
    // Signed out, because nothing here takes what a changed visit would send.
    await act(async () => setFlagged([{ id: "f00d", photo: "p.jpg", asked: false }]));
    await act(async () =>
      changeVisit(id, {
        visitedOn: "2026-12-02",
        score: 7,
        dishes: [],
        people: [],
        newPhotos: [],
        removedPhotos: ["q.jpg"],
      } as never),
    );
    expect(files()).toEqual(["p.jpg"]);
    await act(async () => setFlagged());
  });
});

it("says the same beside their own photo", async () => {
  await act(async () => void (await signIn("apple")));
  // Checked after they signed in.
  face = { id: "f00d", why: "flagged", asked: false };
  await renderRouter("./src/app", { initialUrl: "/name" });
  expect(await screen.findByText(said("your photo"))).toBeOnTheScreen();
  await askAboutIt();
});

it.each([
  ["waiting", "This photo is being checked. Other people can’t see it yet."],
  ["failed", "We couldn’t check this photo, so other people can’t see it. Try adding it again."],
] as const)("says that a photo is %s, with nothing to ask us", async (why, line) => {
  hidden = [{ id: "f00d", photo: "q.jpg", why, asked: false }];
  await open(place);
  expect(await screen.findAllByText(line)).toHaveLength(1);
  expect(screen.queryByText(words)).toBeNull();
  expect(screen.queryByRole("button", { name: "Ask us to look again" })).toBeNull();
});

it("says nothing when no photo was hidden, or the server is older", async () => {
  await open(place);
  expect(await screen.findByLabelText("Photo 1 from your visit")).toBeOnTheScreen();
  expect(screen.queryByText(words)).toBeNull();
});
