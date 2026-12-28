import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { refreshLists } from "../src/lists";
import { reloadPlaces, saveVisit } from "../src/places";
import { refreshSharing } from "../src/sharing";
import { signOutAndClear } from "../src/sync";
import { readTopThree } from "../src/top-three";
import { isFoundBy, isInCode } from "../src/table-people";

/** A stand-in for our server. Each answer is worked out when it is asked for. */
let answers: Record<string, () => Response>;
let asked: { method: string; path: string; body: unknown }[];
let sharing: Record<string, unknown>;
let topThree: boolean | null | undefined;
let topThreeChosen: boolean | undefined;
const done = () => new Response(null, { status: 204 });
const both = { meals: { mine: true, theirs: true }, agreement: "key" };
const someone = (id: string, name: string, more: object = {}) => ({
  id,
  name,
  code: null,
  photo: null,
  names: [name],
  ...more,
});
const ana = someone("ana", "Ana Reed", { code: "ABCD-EFGH", photo: "face", names: ["Ana"] });
const member = (id: string, name: string, code?: string) => ({
  id,
  name,
  code,
  photo: null,
  joined: true,
});
const lunches = {
  id: "lunches",
  name: "Sunday lunches",
  audience: "people",
  ownerId: "alex",
  news: 0,
  people: [member("alex", "Alex"), member("ana", "Ana Reed"), member("tom", "Tom", "K7F2-9QD4")],
};

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
const sent = (method: string, path: string) =>
  asked.filter((one) => one.method === method && one.path === path).map(({ body }) => body);
const visited = (name: string, visitedOn: string, people: string[]) =>
  saveVisit({ place: { name, kind: "Coffee" }, score: 7, visitedOn, people });
const signedIn = () =>
  act(async () => {
    await signIn("apple");
    await Promise.all([refreshLists(), refreshSharing()]);
  });
const people = () =>
  screen.queryAllByTestId("person").map((one) => String(one.props.accessibilityLabel));
const search = (text: string) =>
  fireEvent.changeText(screen.getByLabelText("Search by name or code"), text);

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  asked = [];
  topThree = true;
  topThreeChosen = true;
  sharing = { people: [], requests: [], asked: [], links: 0, hidden: [] };
  const profile = () => ({
    id: "alex",
    name: "Alex",
    photo: null,
    signIns: ["apple"],
    topThree,
    topThreeChosen,
  });
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () => Response.json({ key: "secret-key", profile: profile() }),
    "GET /me": () => Response.json(profile()),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists: [lunches], invitations: [] }),
    "GET /sharing": () => Response.json(sharing),
    "PUT /me/top-three": done,
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    asked.push({ method, path, body: options?.body && JSON.parse(String(options.body)) });
    const answer = answers[`${method} ${path}`];
    if (!answer) throw new Error("no signal");
    return answer();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

describe("the page with everyone", () => {
  it("has each person once, in the group they belong to, those most with you first", async () => {
    visited("Corner Cup", "2026-03-02", ["Ana", "Mum"]);
    visited("Noodle Arch", "2026-03-01", ["Mum", "Kit", "Bo"]);
    visited("Pasta Corner", "2026-02-01", ["Bo"]);
    sharing.people = [
      { ...ana, ...both },
      { ...someone("bo", "Bo"), ...both },
      // Only scores so far, so not at your table.
      someone("lee", "Lee", { meals: { mine: false, theirs: false } }),
    ];
    await signedIn();
    await open("/your-table");
    const headers = (await screen.findAllByRole("header")).map((one) => one.props.children);
    expect(headers).toEqual(["Your table", "At your table", "In a list with you", "Not yet"]);
    expect(people()).toEqual([
      "Bo, 2 visits together",
      "Ana, account code ABCD-EFGH, 1 visit together",
      "Tom, account code K7F2-9QD4, In Sunday lunches",
      "Lee, You share scores",
      "Mum, 2 visits together",
      "Kit, 1 visit together",
    ]);
    await press(/^Tom, /);
    expect(screen).toHavePathname("/person/tom");
    await open("/your-table");
    await press(/^Ana, /);
    expect(screen).toHavePathname("/with");
  });

  it("has everyone in the diary, however many", async () => {
    for (let index = 10; index < 50; index += 1)
      visited(`Cafe ${index}`, "2026-03-02", [`Guest ${index}`]);
    await open("/your-table");
    const list = await screen.findByText("Often with you");
    expect(list).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText("Search by name or code"), "guest 49");
    expect(people()).toEqual(["Guest 49, 1 visit together"]);
  });

  it("finds a name or a code in every group", async () => {
    visited("Corner Cup", "2026-03-02", ["Ana", "Mum"]);
    sharing.people = [{ ...ana, ...both }];
    sharing.requests = [someone("jo", "Jo", { code: "WXYZ-1234", meals: true })];
    await signedIn();
    await open("/your-table");
    await screen.findByText("Jo wants to share a table with you");
    await search("abcd e");
    expect(people()).toEqual(["Ana, account code ABCD-EFGH, 1 visit together"]);
    expect(screen.queryByText(/^Jo wants/)).toBeNull();
    // The name on their account, which isn't the one in your diary.
    await search("reed");
    expect(people()).toHaveLength(1);
    await search("k7f2");
    expect(people()).toEqual(["Tom, account code K7F2-9QD4, In Sunday lunches"]);
    await search("wxyz1234");
    expect(screen.getByText("Jo wants to share a table with you")).toBeOnTheScreen();
    expect(people()).toEqual([]);
    await search("nobody");
    expect(screen.getByText("Nobody here matches “nobody”.")).toBeOnTheScreen();
  });

  it("puts requests first, and that person nowhere else until you answer", async () => {
    sharing.people = [someone("lee", "Lee", { meals: { mine: false, theirs: true } })];
    sharing.requests = [someone("tom", "Tom", { meals: true })];
    await signedIn();
    await open("/your-table");
    expect(await screen.findByText("Tom wants to share a table with you")).toBeOnTheScreen();
    expect(screen.getByText("Lee wants to share a table with you")).toBeOnTheScreen();
    expect(people()).toEqual(["Ana Reed, In Sunday lunches"]);
    await press("Not now, Lee");
    // Still there to say yes to later.
    await waitFor(() => expect(people()).toContain("Lee, You share scores"));
    await press("Add Lee to your table");
    expect(screen).toHavePathname("/together");
  });

  it("asks someone in a list only after saying what you'd share", async () => {
    answers["PUT /sharing/requests/tom"] = () => {
      sharing.asked = [{ id: "tom", name: "Tom" }];
      return done();
    };
    await signedIn();
    await open("/your-table");
    await press("Add Tom to your table");
    expect(sent("PUT", "/sharing/requests/tom")).toEqual([]);
    const [title, words, buttons] = jest.mocked(Alert.alert).mock.lastCall!;
    expect(title).toBe("Ask Tom to your table?");
    expect(words).toMatch(/visits you tag each other in.*average scores and top three places/);
    await act(async () => buttons?.at(-1)?.onPress?.());
    expect(sent("PUT", "/sharing/requests/tom")).toEqual([{ names: ["Tom"], meals: true }]);
    expect(await screen.findByText("Asked")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Add Tom to your table" })).toBeNull();
  });

  it("doesn't take a name in the diary for them, because it could be somebody else's", async () => {
    visited("Corner Cup", "2026-03-02", ["Tom"]);
    answers["PUT /sharing/requests/tom"] = done;
    await signedIn();
    await open("/your-table");
    await press("Add Tom to your table");
    await act(async () => jest.mocked(Alert.alert).mock.lastCall![2]?.at(-1)?.onPress?.());
    expect(sent("PUT", "/sharing/requests/tom")).toEqual([{ names: [], meals: true }]);
  });

  it("invites a name in the diary, or anyone", async () => {
    visited("Corner Cup", "2026-03-02", ["Mum"]);
    await signedIn();
    await open("/your-table");
    await press("Invite Mum to your table");
    expect(await screen.findByRole("header", { name: "Add Mum to your table" })).toBeOnTheScreen();
    await open("/your-table");
    await press("Add to your table");
    expect(await screen.findByRole("header", { name: "Add to your table" })).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "Or somebody else" })).toBeOnTheScreen();
  });

  it("explains itself while nobody is at your table, and needs an account to invite", async () => {
    visited("Corner Cup", "2026-03-02", ["Mum"]);
    await open("/your-table");
    expect(await screen.findByText("The people you eat and drink with")).toBeOnTheScreen();
    await press("Invite Mum to your table");
    expect(screen).toHavePathname("/sign-in");
  });
});

describe("looking someone up", () => {
  it("takes a code with or without its dash, and only once enough is typed", () => {
    expect(isInCode("k7f29", "K7F2-9QD4")).toBe(true);
    expect(isInCode("K7F2-9QD4", "K7F2-9QD4")).toBe(true);
    expect(isInCode("k7", "K7F2-9QD4")).toBe(false);
    expect(isInCode("k7f2", null)).toBe(false);
    expect(isFoundBy("zoe", { name: "Zoë" })).toBe(true);
    expect(isFoundBy(" ", { name: "Zoë" })).toBe(true);
  });
});

describe("someone's top three", () => {
  const best = (overtureId: string, name: string, score: number) => ({
    overtureId,
    name,
    kind: "Restaurant",
    address: "1 Test Street",
    score,
  });
  const three = [
    best("a", "Test Noodles", 9.8),
    best("b", "Made-up Grill", 9),
    best("c", "Pie", 8),
  ];

  it("shows on their page and in a list with you, and is never saved", async () => {
    answers["GET /people/ana/top-three"] = () => Response.json({ places: three });
    answers["GET /people/tom/top-three"] = () => Response.json({ places: three.slice(0, 1) });
    sharing.people = [{ ...ana, ...both }];
    await signedIn();
    await open("/with?name=Ana&id=ana");
    expect(await screen.findByRole("header", { name: "Top three places" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Test Noodles, 1 Test Street, 9.8 out of 10")).toBeOnTheScreen();
    expect(JSON.stringify(db.getAllSync("SELECT * FROM answers"))).not.toContain("Test Noodles");
    await open("/person/tom");
    expect(await screen.findByRole("header", { name: "Top places" })).toBeOnTheScreen();
  });

  it("has the exact kind of each", async () => {
    answers["GET /people/ana/top-three"] = () =>
      Response.json({
        places: [
          { ...best("a", "Test Sweets", 9), kind: "Bakery", exactKind: "Sweets and desserts" },
          { ...best("b", "Test Buns", 8), kind: "Bakery", exactKind: 7 },
        ],
      });
    await signedIn();
    const kinds = (await readTopThree("ana")).map(({ kind }) => kind);
    expect(kinds).toEqual(["Sweets and desserts", "Bakery"]);
  });

  it("leaves no gap from an older server, or for someone who shows none", async () => {
    answers["GET /people/ana/top-three"] = () =>
      Response.json({ error: "not_found" }, { status: 404 });
    answers["GET /people/tom/top-three"] = () => Response.json({ places: [{ name: 3 }, null] });
    sharing.people = [{ ...ana, ...both }];
    await signedIn();
    await open("/with?name=Ana&id=ana");
    await waitFor(() => expect(sent("GET", "/people/ana/top-three")).toHaveLength(1));
    expect(screen.queryByText(/^Top/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    await open("/person/tom");
    await waitFor(() => expect(sent("GET", "/people/tom/top-three")).toHaveLength(1));
    expect(screen.queryByText(/^Top/)).toBeNull();
  });

  const note = "Your table can see your top three places";
  const switchIn = async () => {
    await open("/settings");
    return screen.findByLabelText("Show my top three places");
  };

  it("says once that yours show, to someone with a table who never chose", async () => {
    topThreeChosen = false;
    sharing.people = [{ ...ana, ...both }];
    await signedIn();
    await open("/profile");
    expect(await screen.findByRole("header", { name: note })).toBeOnTheScreen();
    await press("Got it");
    await waitFor(() => expect(screen.queryByText(note)).toBeNull());
    expect(sent("PUT", "/me/top-three")).toEqual([{ told: true }]);
    const settings = await switchIn();
    expect(settings.props.value).toBe(true);
    expect(screen.getByText("On your profile, for people at your table.")).toBeOnTheScreen();
    await fireEvent(settings, "valueChange", false);
    await waitFor(() =>
      expect(sent("PUT", "/me/top-three")).toEqual([{ told: true }, { shown: false }]),
    );
  });

  it.each([
    ["in a list with others, but alone at the table", []],
    ["with someone who shares only scores", [ana]],
    [
      "with someone who hasn't said yes to a table",
      [{ ...ana, meals: { mine: true, theirs: false } }],
    ],
  ])("says nothing of it to someone %s", async (_, atTable) => {
    topThreeChosen = false;
    sharing.people = atTable;
    await signedIn();
    await open("/profile");
    await waitFor(() => expect(sent("GET", "/sharing")).not.toHaveLength(0));
    await screen.findByRole("header", { name: "Your table" });
    expect(screen.queryByText(note)).toBeNull();
  });

  it("counts what an older app kept as on, without a note until the server answers", async () => {
    topThree = null;
    topThreeChosen = undefined;
    sharing.people = [{ ...ana, ...both }];
    await signedIn();
    await open("/profile");
    await screen.findByRole("header", { name: "Your table" });
    expect(screen.queryByText(note)).toBeNull();
    expect((await switchIn()).props.value).toBe(true);
  });

  it("says beside the switch that a change wasn't saved, and goes back", async () => {
    await signedIn();
    await open("/settings");
    const settings = await screen.findByLabelText("Show my top three places");
    answers["PUT /me/top-three"] = () => {
      throw new Error("no signal");
    };
    await fireEvent(settings, "valueChange", false);
    expect(await screen.findAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(/no connection/);
    expect(screen.getByLabelText("Show my top three places").props.value).toBe(true);
  });

  it("offers nothing that an older server doesn't know", async () => {
    topThree = undefined;
    topThreeChosen = undefined;
    sharing.people = [{ ...ana, ...both }];
    sharing.requests = [someone("tom", "Tom", { meals: true })];
    await signedIn();
    await open("/profile");
    await screen.findByRole("header", { name: "Your table" });
    expect(screen.queryByText(note)).toBeNull();
    await open("/settings");
    await screen.findByLabelText("Dark mode");
    expect(screen.queryByLabelText("Show my top three places")).toBeNull();
    await open("/together?from=tom");
    await screen.findByRole("button", { name: "Share a table with Tom" });
    expect(screen.queryByText(/top three/)).toBeNull();
  });

  it.each([
    [true, "Each other’s top three places. You can turn yours off in Settings"],
    [false, "Each other’s top three places, if they’re on. You turned yours off in Settings"],
  ])("is named before you agree, and a yes keeps a choice of %s", async (choice, words) => {
    topThree = choice;
    sharing.requests = [someone("tom", "Tom", { meals: true })];
    answers["POST /sharing/requests/tom/yes"] = () => {
      sharing.requests = [];
      sharing.people = [{ ...someone("tom", "Tom"), ...both }];
      return done();
    };
    await signedIn();
    await open("/together?from=tom");
    expect(await screen.findByText(words)).toBeOnTheScreen();
    await press("Share a table with Tom");
    await waitFor(() => expect(screen).toHavePathname("/with"));
    expect(sent("PUT", "/me/top-three")).toEqual([]);
  });

  it("isn't named to someone who is asked for only scores", async () => {
    sharing.requests = [someone("tom", "Tom")];
    await signedIn();
    await open("/together?from=tom");
    await screen.findByRole("button", { name: "Share scores with Tom" });
    expect(screen.queryByText(/top three/)).toBeNull();
  });
});

describe("faces", () => {
  it("shows someone's picture large, and only if they have one", async () => {
    sharing.people = [
      { ...ana, ...both },
      { ...someone("bo", "Bo"), ...both },
    ];
    await signedIn();
    await open("/with?name=Ana&id=ana");
    await press("Ana’s photo");
    const photos = await screen.findByTestId("photos");
    expect(within(photos).getByLabelText("Photo 1 of 1, Profile photo")).toBeOnTheScreen();
    await press("Close");
    expect(screen.queryByTestId("photos")).toBeNull();
    await open("/with?name=Bo&id=bo");
    await screen.findByRole("header", { name: "Bo" });
    expect(screen.queryByRole("button", { name: "Bo’s photo" })).toBeNull();
  });
});
