import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { File, Paths } from "expo-file-system";
import { renderRouter } from "expo-router/testing-library";
import { ActionSheetIOS, Alert, Share } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { refreshLists } from "../src/lists";
import { eachPerson } from "../src/people";
import { reloadPlaces, saveVisit } from "../src/places";
import { refreshSharing } from "../src/sharing";
import { signOutAndClear } from "../src/sync";
import { codeFor } from "../src/ui/code-to-scan";

/** A stand-in for our server. Each answer is worked out when it is asked for. */
let answers: Record<string, () => Response | Promise<Response>>;
let asked: { method: string; path: string; body: unknown }[];
let sharing: Record<string, unknown>;
const done = () => new Response(null, { status: 204 });
const ana = { id: "ana", name: "Ana Reed", code: "ABCD-EFGH", photo: "face", names: ["Ana"] };
const both = { meals: { mine: true, theirs: true }, agreement: "key" };
const member = (id: string, name: string) => ({ id, name, photo: null, joined: true });
const ramen = {
  id: "ramen",
  name: "Best ramen",
  audience: "people",
  ownerId: "alex",
  news: 0,
  people: [member("alex", "Alex"), member("ana", "Ana Reed"), member("tom", "Tom")],
};

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const sent = (method: string, path: string) =>
  asked.filter((one) => one.method === method && one.path === path).map(({ body }) => body);
const visited = (name: string, visitedOn: string, people: string[]) =>
  saveVisit({ place: { name, kind: "Coffee" }, score: 7, visitedOn, people });
/** Signs in, with what the server knows by now on the phone. */
const signedIn = () =>
  act(async () => {
    await signIn("apple");
    await Promise.all([refreshLists(), refreshSharing()]);
  });
const agree = async (title: RegExp) => {
  const [asks, , buttons] = jest.mocked(Alert.alert).mock.lastCall!;
  expect(asks).toMatch(title);
  await act(async () => buttons?.at(-1)?.onPress?.());
};

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  asked = [];
  sharing = { people: [], requests: [], asked: [], links: 0, hidden: [] };
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () =>
      Response.json({
        key: "secret-key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: ["apple"] },
      }),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists: [ramen], invitations: [] }),
    "GET /sharing": () => Response.json(sharing),
    "POST /sharing/links": () => {
      sharing.links = 1;
      return Response.json({ code: "a-code" });
    },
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
  jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

describe("someone who is only a name", () => {
  it("can be asked with one tap when a list has them, the closest name first", async () => {
    visited("Corner Cup", "2026-03-02", ["Ana"]);
    await signedIn();
    answers["PUT /sharing/requests/ana"] = () => {
      sharing.asked = [{ id: "ana", name: "Ana Reed" }];
      return done();
    };
    await open("/with?name=Ana");
    await press("Add Ana to your table");
    const rows = await screen.findAllByRole("button", { name: /^Ask / });
    expect(rows.map((one) => one.props.accessibilityLabel)).toEqual(["Ask Ana Reed", "Ask Tom"]);
    expect(screen.getAllByText("In Best ramen")).toHaveLength(2);
    await press("Ask Ana Reed");
    expect(await screen.findByText("Asked")).toBeOnTheScreen();
    expect(sent("PUT", "/sharing/requests/ana")).toEqual([
      { names: ["Ana"], meals: true, invite: expect.any(String) },
    ]);
    expect(screen.queryByRole("button", { name: "Ask Ana Reed" })).toBeNull();
  });

  it("can be sent a link, or asked by their code", async () => {
    visited("Corner Cup", "2026-03-02", ["Mum"]);
    await signedIn();
    await open("/with?name=Mum");
    await press("Add Mum to your table");
    expect(screen.getByRole("button", { name: "They have TasteDiary" })).toBeOnTheScreen();
    expect(sent("POST", "/sharing/links")).toEqual([]);
    await press("Send a link");
    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1));
    expect(jest.mocked(Share.share).mock.lastCall?.[0]).toEqual({
      message: expect.stringMatching(
        /^I keep a diary of the places I eat and drink in TasteDiary\.\n\nJoin my table, and we’ll both see the visits we tag each other in, and each other’s scores\.\n\nhttps:\S+\/together#a-code$/,
      ),
    });
    expect(sent("POST", "/sharing/links")).toEqual([
      { names: ["Mum"], meals: true, invite: expect.any(String) },
    ]);
  });

  it("uses an invite that wasn't sent the next time", async () => {
    visited("Corner Cup", "2026-03-02", ["Mum"]);
    jest
      .mocked(Share.share)
      .mockResolvedValue({ action: "dismissedAction", activityType: undefined });
    await signedIn();
    await open("/with?name=Mum");
    await press("Add Mum to your table");
    for (const times of [1, 2]) {
      await press("Send a link");
      await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(times));
    }
    expect(sent("POST", "/sharing/links")).toHaveLength(1);
    expect(screen.queryByText("Invited, not answered yet")).toBeNull();
  });

  it("can have unused invites stopped, once sure", async () => {
    visited("Corner Cup", "2026-03-02", ["Mum"]);
    sharing.links = 2;
    answers["DELETE /sharing/links"] = () => {
      sharing.links = 0;
      return done();
    };
    await signedIn();
    await open("/with?name=Mum");
    await press("Add Mum to your table");
    expect(
      await screen.findByText("2 invites and requests haven’t been answered yet."),
    ).toBeOnTheScreen();
    await press("Take back invites and requests");
    expect(sent("DELETE", "/sharing/links")).toEqual([]);
    await agree(/Take back/);
    await waitFor(() => expect(screen.queryByText(/haven’t been answered/)).toBeNull());
  });

  it("needs an account first", async () => {
    visited("Corner Cup", "2026-03-02", ["Ana"]);
    await open("/with?name=Ana");
    await press("Add Ana to your table");
    expect(screen).toHavePathname("/sign-in");
  });
});

describe("invites and requests that wait", () => {
  beforeEach(() => visited("Corner Cup", "2026-03-02", ["Ana"]));

  it("lets a request be taken back when there is no invite", async () => {
    sharing.asked = [{ id: "ana", name: "Ana Reed" }];
    answers["DELETE /sharing/links"] = () => {
      sharing.asked = [];
      return done();
    };
    await signedIn();
    await open("/with?name=Ana");
    await press("Add Ana to your table");
    expect(
      await screen.findByText("1 invite or request hasn’t been answered yet."),
    ).toBeOnTheScreen();
    await press("Take back invites and requests");
    await agree(/Take back/);
    expect(await screen.findByRole("button", { name: "Ask Ana Reed" })).toBeOnTheScreen();
  });

  it("makes a new invite once the last one was used", async () => {
    await signedIn();
    await open("/with?name=Ana");
    await press("Add Ana to your table");
    await press("Send a link");
    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1));
    sharing.links = 0;
    await press("Send a link");
    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(2));
    expect(sent("POST", "/sharing/links")).toHaveLength(2);
  });

  it("shows a dot on Discover for a request, as soon as the app opens", async () => {
    await signedIn();
    sharing.requests = [{ id: "ana", name: "Ana Reed", code: null, photo: null, meals: true }];
    await open("/");
    expect(await screen.findByRole("tab", { name: "Discover, something new" })).toBeOnTheScreen();
  });
});

describe("someone you share meals with", () => {
  beforeEach(async () => {
    visited("Corner Cup", "2026-03-02", ["Ana", "Annie"]);
    visited("Noodle Arch", "2026-02-01", ["Annie"]);
    visited("Pasta Corner", "2026-01-05", ["Mum"]);
    sharing.people = [{ ...ana, ...both, names: ["Ana", "Annie"] }];
    await signedIn();
  });

  it("is one person, however many names they have", async () => {
    await open("/with?name=Annie");
    expect(await screen.findByRole("header", { name: "Ana" })).toBeOnTheScreen();
    expect(screen.getByText("At your table. 2 visits together")).toBeOnTheScreen();
    expect(screen.getByText("Corner Cup")).toBeOnTheScreen();
    expect(screen.getByText("Noodle Arch")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Add Ana to your table" })).toBeNull();
    expect(screen.getByText("Best ramen")).toBeOnTheScreen();
    expect(screen.getByTestId("face-photo")).toBeOnTheScreen();
  });

  it("has one name wherever a visit is listed, and once", async () => {
    await open("/with?name=Ana");
    expect(await screen.findAllByText("With Ana")).toHaveLength(2);
    await open("/search");
    await fireEvent.changeText(await screen.findByLabelText("Search your diary"), "corner cup");
    expect(await screen.findByText("With Ana")).toBeOnTheScreen();
    await open("/");
    expect(await screen.findAllByText(/With Ana$/)).not.toHaveLength(0);
    expect(screen.queryByText(/Annie/)).toBeNull();
  });

  it("is found and counted once in search, by either name", async () => {
    await open("/search");
    await fireEvent.changeText(await screen.findByLabelText("Search your diary"), "annie");
    expect(await screen.findByRole("button", { name: "Ana, 2 visits together" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Annie,/ })).toBeNull();
  });

  it("answers a question about one name with the visits of all of them", async () => {
    await open("/search");
    const text = "When did I go out with Ana?";
    await fireEvent.changeText(await screen.findByLabelText("Search your diary"), text);
    await fireEvent(screen.getByLabelText("Search your diary"), "submitEditing", {
      nativeEvent: { text },
    });
    const answer = await screen.findByTestId("answer");
    expect(within(answer).getByText("Noodle Arch")).toBeOnTheScreen();
    expect(within(answer).getByLabelText("Ana, 2 visits together")).toBeOnTheScreen();
  });

  it("is offered once when saying who was there", async () => {
    await open(`/place/${db.getAllSync<{ id: string }>("SELECT id FROM places")[0]!.id}`);
    await press("Log a visit");
    await press("8");
    await press("With, Add people");
    expect(await screen.findByRole("button", { name: "Ana" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Annie" })).toBeNull();
  });

  it("can be given a name that isn't alike, and lose one", async () => {
    answers["PUT /sharing/people/ana"] = () => {
      sharing.people = [{ ...ana, names: ["Ana", "Mum"] }];
      return done();
    };
    await open("/with?name=Ana");
    await press("Also in your diary as Annie");
    const box = (name: RegExp) => screen.getByRole("checkbox", { name });
    expect(box(/^Annie/)).toBeChecked();
    await fireEvent.press(box(/^Annie/));
    await fireEvent.press(box(/^Mum/));
    await press("Done");
    await waitFor(() =>
      expect(sent("PUT", "/sharing/people/ana")).toEqual([{ names: ["Ana", "Mum"] }]),
    );
    expect(await screen.findByText("Pasta Corner")).toBeOnTheScreen();
    expect(screen.queryByText("Noodle Arch")).toBeNull();
  });

  it("can be stopped from the top, however many visits there are", async () => {
    jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => undefined);
    await open("/with?name=Ana");
    await press("More about Ana");
    const [{ options }, then] = jest.mocked(ActionSheetIOS.showActionSheetWithOptions).mock
      .lastCall!;
    await act(async () => then(options.indexOf("Stop sharing")));
    expect(jest.mocked(Alert.alert).mock.lastCall![0]).toBe("Stop sharing a table with Ana?");
  });

  it("can lose every name, and still has a page", async () => {
    answers["PUT /sharing/people/ana"] = () => {
      sharing.people = [{ ...ana, ...both, names: [] }];
      return done();
    };
    await open("/with?name=Ana&id=ana");
    await press("Also in your diary as Annie");
    for (const name of [/^Ana,/, /^Annie,/])
      await fireEvent.press(screen.getByRole("checkbox", { name }));
    await press("Done");
    expect(await screen.findByRole("header", { name: "Ana Reed" })).toBeOnTheScreen();
    expect(
      screen.getByRole("button", { name: "Which names in your diary are Ana Reed?" }),
    ).toBeOnTheScreen();
  });

  it("goes back to being a name when it stops, once sure", async () => {
    answers["DELETE /sharing/people/ana"] = () => {
      sharing.people = [];
      return done();
    };
    await open("/with?name=Ana");
    await press("Stop sharing");
    expect(sent("DELETE", "/sharing/people/ana")).toEqual([]);
    expect(jest.mocked(Alert.alert).mock.lastCall![1]).toMatch(/visits and scores/);
    await agree(/Stop sharing a table with Ana\?/);
    expect(await screen.findByRole("button", { name: "Add Ana to your table" })).toBeOnTheScreen();
    expect(screen.getByText("1 visit together")).toBeOnTheScreen();
  });

  it("can be blocked, even without a list together", async () => {
    answers["PUT /blocks/ana"] = done;
    jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => undefined);
    await open("/with?name=Ana");
    await press("More about Ana");
    const [{ options }, then] = jest.mocked(ActionSheetIOS.showActionSheetWithOptions).mock
      .lastCall!;
    await act(async () => then(options.indexOf("Block Ana")));
    sharing.people = [];
    await agree(/Block Ana\?/);
    await waitFor(() => expect(sent("PUT", "/blocks/ana")).toHaveLength(1));
    await waitFor(() => expect(screen).not.toHavePathname("/with"));
  });
});

it("opens someone whose name in the diary is somebody else's", async () => {
  visited("Corner Cup", "2026-03-02", ["Ana Reed"]);
  sharing.people = [{ ...ana, ...both, names: [] }];
  await signedIn();
  await open("/with?name=Ana%20Reed&id=ana");
  expect(await screen.findByText("At your table")).toBeOnTheScreen();
  expect(screen.queryByText("Corner Cup")).toBeNull();
  await open("/with?name=Ana%20Reed");
  expect(await screen.findByText("1 visit together")).toBeOnTheScreen();
});

it("counts a visit once when it has two names of one person", () => {
  const people = eachPerson(
    [{ visit: { people: ["Ana", "Annie"] } }, { visit: { people: ["annie", "Tom"] } }] as never,
    [{ ...ana, names: ["Ana", "Annie"] }],
  );
  expect(people).toMatchObject([
    { name: "Ana", visits: 2, sharer: { id: "ana" } },
    { name: "Tom", visits: 1 },
  ]);
});

describe("someone you only share scores with", () => {
  const sharer = (mine: boolean, theirs: boolean) => ({
    ...ana,
    meals: { mine, theirs },
    agreement: mine && theirs ? "key" : null,
  });
  beforeEach(() => {
    visited("Corner Cup", "2026-03-02", ["Ana"]);
    answers["PUT /sharing/people/ana/meals"] = () => {
      const [{ meals }] = sharing.people as [ReturnType<typeof sharer>];
      sharing.people = [sharer(true, meals.theirs)];
      return done();
    };
  });

  it("can be asked to share meals, once you have read what that means", async () => {
    sharing.people = [sharer(false, false)];
    await signedIn();
    await open("/with?name=Ana");
    expect(await screen.findByText("Sharing scores. 1 visit together")).toBeOnTheScreen();
    await press("Add Ana to your table");
    expect(screen).toHavePathname("/together");
    expect(await screen.findByText(/^The visits you tag each other in/)).toBeOnTheScreen();
    expect(sent("PUT", "/sharing/people/ana/meals")).toEqual([]);
    await press("Share a table with Ana");
    await waitFor(() => expect(screen).toHavePathname("/with"));
    expect(sent("PUT", "/sharing/people/ana/meals")).toHaveLength(1);
    expect(
      await screen.findByText("You said yes to sharing a table. Ana hasn’t yet."),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Add Ana to your table" })).toBeNull();
  });

  it("asks you at the top of Lists, and starts with your yes", async () => {
    sharing.people = [sharer(false, true)];
    await signedIn();
    await open("/lists");
    expect(await screen.findByText("Ana wants to share a table with you")).toBeOnTheScreen();
    await press("See what you’d share");
    await press("Share a table with Ana");
    expect(await screen.findByText("At your table. 1 visit together")).toBeOnTheScreen();
  });

  it("stops asking in Lists after a no, and can still be found on their page", async () => {
    sharing.people = [sharer(false, true)];
    await signedIn();
    await open("/lists");
    await press("Not now, Ana");
    expect(screen.queryByText(/wants to share a table/)).toBeNull();
    await open("/lists");
    await screen.findByRole("button", { name: /^Best ramen/ });
    expect(screen.queryByText(/wants to share a table/)).toBeNull();
    await open("/with?name=Ana");
    expect(await screen.findByText("Ana wants to share a table with you")).toBeOnTheScreen();
  });

  it("says that only scores stop", async () => {
    sharing.people = [sharer(false, false)];
    await signedIn();
    await open("/with?name=Ana");
    await press("Stop sharing");
    expect(jest.mocked(Alert.alert).mock.lastCall![0]).toBe("Stop sharing scores with Ana?");
  });

  it("offers nothing while the server knows nothing of meals", async () => {
    sharing.people = [ana];
    await signedIn();
    await open("/with?name=Ana");
    await screen.findByText("Sharing scores. 1 visit together");
    expect(screen.queryByRole("button", { name: "Add Ana to your table" })).toBeNull();
  });
});

describe("requests in Lists", () => {
  beforeEach(async () => {
    sharing.requests = [{ id: "ana", name: "Ana Reed", code: null, photo: null, meals: true }];
    await signedIn();
  });

  it("wait at the top, and open what both would see", async () => {
    await open("/lists");
    expect(await screen.findByText("Ana Reed wants to share a table with you")).toBeOnTheScreen();
    expect(screen.getByText("You’re both in Best ramen.")).toBeOnTheScreen();
    await press("See what you’d share");
    expect(screen).toHavePathname("/together");
    expect(
      await screen.findByRole("button", { name: "Share a table with Ana Reed" }),
    ).toBeOnTheScreen();
  });

  it("go away with a no", async () => {
    answers["DELETE /sharing/requests/ana"] = () => {
      sharing.requests = [];
      return done();
    };
    await open("/lists");
    await press("No thanks, Ana Reed");
    await waitFor(() => expect(screen.queryByText(/wants to share a table/)).toBeNull());
    expect(sent("DELETE", "/sharing/requests/ana")).toHaveLength(1);
  });

  it("don't stop the lists from showing when only they can't be asked for", async () => {
    delete answers["GET /sharing"];
    await open("/lists");
    expect(await screen.findByRole("button", { name: /^Best ramen/ })).toBeOnTheScreen();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the people on your profile", () => {
  it("are only those at your table, with a way to everyone else", async () => {
    visited("Corner Cup", "2026-03-02", ["Ana", "Mum"]);
    sharing.people = [
      { ...ana, ...both },
      { ...ana, id: "kim", name: "Kim", names: [] },
    ];
    sharing.requests = [{ id: "tom", name: "Tom", photo: null, meals: true }];
    await signedIn();
    await open("/profile");
    expect(await screen.findByRole("header", { name: "Your table" })).toBeOnTheScreen();
    const names = screen.getAllByTestId("person").map((one) => one.props.accessibilityLabel);
    expect(names).toEqual(["Ana"]);
    await press("1 request to answer");
    expect(screen).toHavePathname("/your-table");
    await open("/profile");
    await press("Ana");
    expect(screen).toHavePathname("/with");
  });

  it("says who will be there before anyone is", async () => {
    visited("Corner Cup", "2026-03-02", ["Mum"]);
    await open("/profile");
    expect(
      await screen.findByText("The people you eat with show here, once you’ve both said yes."),
    ).toBeOnTheScreen();
    await press("See everyone you eat with");
    expect(screen).toHavePathname("/your-table");
  });
});

it("can invite someone you share meals with to a list, without another list together", async () => {
  sharing.people = [{ ...ana, ...both, id: "kim", name: "Kim Lee", names: ["Kim"] }];
  answers["PUT /lists/ramen/people/kim"] = done;
  await signedIn();
  await open("/share/ramen");
  await press("Invite Kim");
  await waitFor(() => expect(sent("PUT", "/lists/ramen/people/kim")).toHaveLength(1));
});

describe("hiding a score", () => {
  const choose = async (label: string) => {
    const [options, then] = jest.mocked(ActionSheetIOS.showActionSheetWithOptions).mock.lastCall!;
    const index = options.options.indexOf(label);
    expect(index).toBeGreaterThanOrEqual(0);
    await act(async () => then(index));
  };
  const placeId = () => db.getAllSync<{ id: string }>("SELECT id FROM places")[0]!.id;
  beforeEach(() => {
    jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => undefined);
  });

  it("keeps the average of a real place to yourself, until you show it again", async () => {
    saveVisit({
      place: { name: "Corner Cup", kind: "Coffee", overtureId: "real" },
      score: 7,
      visitedOn: "2026-03-02",
    });
    answers["PUT /sharing/hidden"] = () => {
      sharing.hidden = (sharing.hidden as string[]).length > 0 ? [] : ["real"];
      return done();
    };
    await signedIn();
    await open(`/place/${placeId()}`);
    await press("More about Corner Cup");
    await choose("Hide my score");
    expect(
      await screen.findByText(
        "The people you share scores with can’t see your average, and it isn’t in your top three",
      ),
    ).toBeOnTheScreen();
    await press("More about Corner Cup");
    await choose("Show my score");
    await waitFor(() =>
      expect(
        screen.queryByText(
          "The people you share scores with can’t see your average, and it isn’t in your top three",
        ),
      ).toBeNull(),
    );
    expect(sent("PUT", "/sharing/hidden")).toEqual([
      { place: "real", hidden: true },
      { place: "real", hidden: false },
    ]);
  });

  it("isn't offered without an account", async () => {
    saveVisit({
      place: { name: "Corner Cup", kind: "Coffee", overtureId: "real" },
      score: 7,
      visitedOn: "2026-03-02",
    });
    await open(`/place/${placeId()}`);
    await screen.findByRole("button", { name: "Log a visit" });
    expect(screen.queryByRole("button", { name: /^More about/ })).toBeNull();
  });

  it("leaves the number of photos in sight", async () => {
    saveVisit({
      place: { name: "Corner Cup", kind: "Coffee", overtureId: "real" },
      score: 7,
      visitedOn: "2026-03-02",
      photos: ["one", "two"].map((text) => {
        const file = new File(Paths.cache, `${text}.jpg`);
        void file.write(text);
        return file.uri;
      }),
    });
    await signedIn();
    await open(`/place/${placeId()}`);
    await screen.findByRole("button", { name: "More about Corner Cup" });
    expect(screen.getByTestId("photo-counter", { includeHiddenElements: true })).toHaveStyle({
      right: 68,
    });
  });

  it("isn't offered for a place added by hand, which nobody sees", async () => {
    visited("Corner Cup", "2026-03-02", []);
    await signedIn();
    await open(`/place/${placeId()}`);
    await screen.findByRole("button", { name: "Log a visit" });
    expect(screen.queryByRole("button", { name: /^More about/ })).toBeNull();
  });
});

it("draws a code that holds the whole link", async () => {
  const link = `https://tastediary.app/together#${"A".repeat(43)}`;
  const make = jest.requireActual<typeof import("qrcode-generator")>("qrcode-generator");
  const right = make(0, "M");
  right.addData(link);
  right.make();
  const count = right.getModuleCount();
  let dark = 0;
  for (let row = 0; row < count; row++)
    for (let column = 0; column < count; column++) if (right.isDark(row, column)) dark += 1;
  const { path, whole } = codeFor(link);
  expect(whole).toBe(count + 8);
  expect(path.match(/M/g)).toHaveLength(dark);
  // The corner that cameras look for, inside the light edge.
  expect(path.startsWith("M4 4h1v1h-1z")).toBe(true);
});
