import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { linkedNames, linkNames, readLinks } from "../src/linked";
import { keep, refreshLists } from "../src/lists";
import { readEntries, reloadPlaces, saveVisit } from "../src/places";
import { block, leaveBehind } from "../src/safety";
import { refreshSharing } from "../src/sharing";
import { signOutAndClear } from "../src/sync";
import { nameFor } from "../src/table-people";

/** A stand-in for our server. Each answer is worked out when it is asked for. */
let answers: Record<string, () => Response | Promise<Response>>;
let asked: { method: string; path: string; body: unknown }[];
let sharing: Record<string, unknown>;
let lists: object[];
const done = () => new Response(null, { status: 204 });
const both = { meals: { mine: true, theirs: true }, agreement: "key" };
const member = (id: string, name: string, code: string, photo: string | null = null) => ({
  id,
  name,
  code,
  photo,
  joined: true,
});
const lunches = {
  id: "lunches",
  name: "Sunday lunches",
  audience: "people",
  ownerId: "alex",
  news: 0,
  people: [
    member("alex", "Alex", "AAAA-AAAA"),
    member("lottie", "Charlotte Webb", "K7F2-9QD4", "face"),
  ],
};

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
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
const openSheet = async () => {
  const [place] = db.getAllSync<{ id: string }>("SELECT id FROM places");
  await open(`/place/${place!.id}`);
  await press("Log a visit");
  await press("8");
  await press("With, Add people");
};
const type = (text: string) =>
  fireEvent.changeText(screen.getByLabelText("Find or add a name"), text);

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  asked = [];
  lists = [lunches];
  sharing = { people: [], requests: [], asked: [], links: 0, hidden: [], linked: [] };
  const profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"] };
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () => Response.json({ key: "secret-key", profile }),
    "GET /me": () => Response.json(profile),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists, invitations: [] }),
    "GET /sharing": () => Response.json(sharing),
    "PUT /sharing/linked/lottie": done,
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

const found = "Charlotte Webb, account code K7F2-9QD4, In Sunday lunches";

describe("saying whose account a name is", () => {
  it("finds someone in a list, asks who they are, and brings the earlier visits along", async () => {
    visited("Corner Cup", "2026-03-01", ["Char"]);
    visited("Noodle Arch", "2026-03-02", ["Char", "Kit"]);
    await signedIn();
    await openSheet();
    await type("charl");
    await press(found);
    expect(await screen.findByText("Is this Char?")).toBeOnTheScreen();
    expect(screen.getByText(/2 visits with Char.*nobody is told/)).toBeOnTheScreen();
    await press("Yes, that’s Char");
    expect(await screen.findByRole("button", { name: "Remove Char" })).toBeOnTheScreen();
    expect(sent("PUT", "/sharing/linked/lottie")).toEqual([{ names: ["Char"] }]);
    // It shares nothing, so nobody else sees this visit.
    expect(screen.queryByText(/will see this visit/)).toBeNull();
    expect(readEntries().map(({ visit }) => visit.people)).toEqual([["Char", "Kit"], ["Char"]]);
    await type("char");
    expect(screen.queryByRole("button", { name: found })).toBeNull();
  });

  it("finds them by their code, and doesn't ask when no name is like theirs", async () => {
    visited("Corner Cup", "2026-03-01", ["Kit"]);
    await signedIn();
    await openSheet();
    await type("k7f29");
    await press(found);
    expect(await screen.findByRole("button", { name: "Remove Charlotte Webb" })).toBeOnTheScreen();
    expect(linkedNames("lottie")).toEqual(["Charlotte Webb"]);
  });

  it("asks for an equal name too, and gives somebody else a name of their own", async () => {
    visited("Corner Cup", "2026-03-01", ["Charlotte Webb"]);
    await signedIn();
    await openSheet();
    await type("webb");
    await press(found);
    await press("No, someone else");
    const added = "Charlotte Webb (K7F2)";
    expect(await screen.findByRole("button", { name: `Remove ${added}` })).toBeOnTheScreen();
    expect(linkedNames("lottie")).toEqual([added]);
  });

  it("works without signal, and sends it later", async () => {
    await signedIn();
    delete answers["PUT /sharing/linked/lottie"];
    await act(async () => linkNames("lottie", ["Char"]));
    expect(readLinks()).toEqual([{ id: "lottie", names: ["Char"], isUnsent: true }]);
    answers["PUT /sharing/linked/lottie"] = done;
    await act(refreshSharing);
    expect(readLinks()).toEqual([{ id: "lottie", names: ["Char"] }]);
  });

  it("sends each change once, also when the phone reads its list anew meanwhile", async () => {
    await signedIn();
    answers["PUT /sharing/linked/lottie"] = () => {
      if (sent("PUT", "/sharing/linked/lottie").length > 5) throw new Error("endless");
      keep("/sharing/linked", JSON.parse(JSON.stringify(readLinks())));
      return done();
    };
    await act(async () => linkNames("lottie", ["Char"]));
    expect(sent("PUT", "/sharing/linked/lottie")).toEqual([{ names: ["Char"] }]);
    expect(readLinks()).toEqual([{ id: "lottie", names: ["Char"] }]);
  });

  it("sends a name that changed while the last one was on its way", async () => {
    await signedIn();
    answers["PUT /sharing/linked/lottie"] = () => {
      if (sent("PUT", "/sharing/linked/lottie").length === 1) linkNames("lottie", ["Lottie"]);
      return done();
    };
    await act(async () => linkNames("lottie", ["Char"]));
    expect(sent("PUT", "/sharing/linked/lottie")).toEqual([
      { names: ["Char"] },
      { names: ["Lottie"] },
    ]);
    expect(readLinks()).toEqual([{ id: "lottie", names: ["Lottie"] }]);
  });

  it("stays on the phone with an older server, and comes to a new phone from a newer one", async () => {
    delete sharing.linked;
    delete answers["PUT /sharing/linked/lottie"];
    await signedIn();
    await act(async () => linkNames("lottie", ["Char"]));
    await act(refreshSharing);
    expect(linkedNames("lottie")).toEqual(["Char"]);
    await act(signOutAndClear);
    expect(readLinks()).toEqual([]);
    sharing.linked = [{ id: "lottie", names: ["Char"] }];
    await signedIn();
    expect(linkedNames("lottie")).toEqual(["Char"]);
  });
});

describe("someone who is linked", () => {
  const linked = async () => {
    visited("Corner Cup", "2026-03-01", ["Char"]);
    visited("Noodle Arch", "2026-03-02", ["Lottie", "Kit"]);
    sharing.linked = [{ id: "lottie", names: ["Char", "Lottie"] }];
    await signedIn();
  };

  it("is on Your table once", async () => {
    await linked();
    await open("/your-table");
    await screen.findByText("In a list with you");
    expect(people()).toEqual([
      "Char, account code K7F2-9QD4, 2 visits together. In Sunday lunches",
      "Kit, 1 visit together",
    ]);
  });

  it("is only a name again once it is undone, with every visit as it was", async () => {
    await linked();
    const before = JSON.stringify(readEntries());
    await open("/with?name=Char");
    expect(await screen.findByText(/Char is Charlotte Webb \(K7F2-9QD4\)/)).toBeOnTheScreen();
    expect(screen.getByText("2 visits together")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Stop sharing" })).toBeNull();
    await press("Not the same person");
    const [, , buttons] = jest.mocked(Alert.alert).mock.lastCall!;
    await act(async () => buttons?.at(-1)?.onPress?.());
    expect(sent("PUT", "/sharing/linked/lottie")).toEqual([{ names: [] }]);
    expect(await screen.findByText("1 visit together")).toBeOnTheScreen();
    expect(screen.getByText("Does Char use TasteDiary?")).toBeOnTheScreen();
    expect(JSON.stringify(readEntries())).toBe(before);
  });

  it("is only a name again without a list together, or once blocked", async () => {
    await linked();
    lists = [];
    await act(refreshLists);
    await open("/your-table");
    expect(people()).toEqual(expect.arrayContaining(["Char, 1 visit together"]));
    sharing.linked = [];
    answers["PUT /blocks/lottie"] = done;
    await act(async () => {
      await block("lottie");
      await leaveBehind("lottie");
    });
    expect(readLinks()).toEqual([]);
  });

  it("is known by those names once they are at your table", async () => {
    await linked();
    answers["PUT /sharing/people/lottie"] = () => {
      sharing.people = [{ ...lunches.people[1], ...both, names: ["Char", "Lottie"] }];
      return done();
    };
    sharing.people = [{ ...lunches.people[1], ...both, names: ["Char"] }];
    await act(refreshSharing);
    expect(sent("PUT", "/sharing/people/lottie")).toEqual([{ names: ["Char", "Lottie"] }]);
  });
});

it("never gives two people one name", () => {
  const ana = { id: "ana", name: "Ana", photo: null, code: "K7F2-9QD4" };
  const taken = ["Ana", "Ana 2"];
  const isTaken = (name: string) => taken.includes(name);
  expect(nameFor(ana, () => false)).toBe("Ana");
  expect(nameFor(ana, isTaken)).toBe("Ana (K7F2)");
  expect(nameFor({ ...ana, code: null }, isTaken)).toBe("Ana 3");
});
