import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { Alert, Share } from "react-native";
import { codeIn, scanned } from "../src/account-code";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { invitedWords, inviteId, inviteToVisit, noteInvited } from "../src/invited";
import { recall, refreshLists } from "../src/lists";
import { changeVisit, readEntries, reloadPlaces, saveVisit } from "../src/places";
import { placesAddress, serverAddress } from "../src/server";
import { refreshSharing, setNames } from "../src/sharing";
import { signOutAndClear } from "../src/sync";
import { shareEarlier } from "../src/tagging";

/** A stand-in for our server. Each answer is worked out when it is asked for. */
let answers: Record<string, () => Response | Promise<Response>>;
let asked: { method: string; path: string; body: unknown }[];
let sharing: Record<string, unknown>;
const done = () => new Response(null, { status: 204 });
const both = { meals: { mine: true, theirs: true }, agreement: "key" };
const ana = { id: "ana", name: "Ana Reed", code: "K7F2-9QD4", photo: null, names: ["Ana"] };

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
/** Says yes to the last invite that was sent, or to none of them. */
const saysYes = async (as: object = ana) => {
  const asks = [...sent("POST", "/sharing/codes"), ...sent("POST", "/sharing/links")];
  const { invite } = (asks.at(-1) ?? {}) as { invite?: string };
  sharing.people = [{ ...ana, ...both, invite, ...as }];
  await act(refreshSharing);
};
/** Who sees each visit, the latest first. */
const seenBy = () => readEntries().map(({ visit }) => (visit.sharedWith ?? []).map(({ id }) => id));
const byCode = async (code = "K7F2-9QD4") => {
  await press("They have TasteDiary");
  await fireEvent.changeText(await screen.findByLabelText(/account code$/), code);
  await press("Send request");
  await screen.findByText("If that code is right, they’ll get your request.");
  // The names are under it, with a "Done" of their own.
  await fireEvent.press(screen.getAllByRole("button", { name: "Done" })[0]!);
};
/** Opens a new visit with Ana on it, up to the names. */
const logWithAna = async () => {
  const [place] = db.getAllSync<{ id: string }>("SELECT id FROM places");
  await open(`/place/${place!.id}`);
  await press("Log a visit");
  await press("8");
  await press("With, Add people");
  await press("Ana");
};
const inviteFrom = (visitId: string, id: string) => {
  noteInvited({ id, name: "Ana", by: "link" });
  inviteToVisit(visitId, [id]);
};
const later = (days: number) => {
  const now = Date.now();
  jest.spyOn(Date, "now").mockReturnValue(now + days * 24 * 60 * 60 * 1000);
};

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  asked = [];
  sharing = { people: [], requests: [], asked: [], links: 0, hidden: [], linked: [] };
  const profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"], code: "R6DN-4WX9" };
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () => Response.json({ key: "secret-key", profile }),
    "GET /me": () => Response.json(profile),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists: [], invitations: [] }),
    "GET /sharing": () => Response.json(sharing),
    "POST /sharing/codes": done,
    "POST /sharing/links": () => {
      sharing.links = 1;
      return Response.json({ code: "a-code" });
    },
    "DELETE /sharing/links": done,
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
  visited("Corner Cup", "2026-03-01", ["Ana"]);
});
afterEach(async () => {
  jest.mocked(Date.now).mockRestore?.();
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

describe("inviting from a visit", () => {
  beforeEach(signedIn);

  it("shares that visit once they say yes, and no other", async () => {
    await logWithAna();
    expect(await screen.findByText("Can’t see this visit")).toBeOnTheScreen();
    await press("Invite Ana");
    await byCode();
    expect(sent("POST", "/sharing/codes")).toEqual([
      { code: "K7F2-9QD4", names: ["Ana"], meals: true, invite: expect.any(String) },
    ]);
    expect(await screen.findByText("Invited, not answered yet")).toBeOnTheScreen();
    expect(
      screen.getAllByText(/If Ana says yes, you both see this visit.*Until then, only you can/)
        .length,
    ).toBeGreaterThan(0);
    await press("Done");
    await press("Save visit");
    expect(seenBy()).toEqual([[], []]);
    await saysYes();
    expect(seenBy()).toEqual([["ana"], []]);
    // It happens once.
    expect(recall("/sharing/invited")).toEqual([]);
  });

  it("shares nothing after an invite that wasn't from the visit", async () => {
    await open("/with?name=Ana");
    await press("Add Ana to your table");
    await press("Send a link");
    expect(await screen.findByText("Invited, not answered yet")).toBeOnTheScreen();
    await saysYes();
    expect(seenBy()).toEqual([[]]);
    expect(await screen.findByText("Share 1 earlier visit with Ana?")).toBeOnTheScreen();
  });

  it("shares a saved visit that was opened to invite them, even if it is closed unchanged", async () => {
    await open(`/visit/${readEntries()[0]!.visit.id}`);
    await press("With, Ana");
    await press("Invite Ana");
    await byCode();
    await saysYes();
    expect(seenBy()).toEqual([["ana"]]);
  });

  it("takes everything back at once, and says so first", async () => {
    await logWithAna();
    await press("Invite Ana");
    await press("Send a link");
    await screen.findByText("Invited, not answered yet");
    await press("Take back the invite to Ana");
    const [, words, buttons] = jest.mocked(Alert.alert).mock.lastCall!;
    expect(words).toMatch(/also to other people/);
    await act(async () => buttons?.at(-1)?.onPress?.());
    expect(await screen.findByText("Can’t see this visit")).toBeOnTheScreen();
    expect(screen.getAllByText("Only you can see these names.").length).toBe(1);
  });

  it("isn't offered without an account, or for someone at your table", async () => {
    await act(async () => saysYes());
    await logWithAna();
    expect(screen.queryByRole("button", { name: "Invite Ana" })).toBeNull();
    await act(signOutAndClear);
    visited("Corner Cup", "2026-03-01", ["Ana"]);
    await logWithAna();
    expect(screen.queryByRole("button", { name: "Invite Ana" })).toBeNull();
  });
});

describe("an invite that waits", () => {
  beforeEach(async () => {
    await signedIn();
    await act(async () => {
      inviteFrom(readEntries()[0]!.visit.id, "first");
    });
  });

  it("ends without saying whether it was a no", async () => {
    later(15);
    await open("/with?name=Ana");
    expect(await screen.findByText("Your invite has ended")).toBeOnTheScreen();
    expect(screen.getByText(/Nothing was shared/)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Invite Ana again" })).toBeOnTheScreen();
    await saysYes({ invite: "first" });
    expect(seenBy()).toEqual([[]]);
  });

  it("shares nothing when it was you who said yes, to a request of theirs", async () => {
    sharing.requests = [{ ...ana, names: undefined, meals: true }];
    answers["POST /sharing/requests/ana/yes"] = () => {
      Object.assign(sharing, { requests: [], people: [{ ...ana, ...both }] });
      return done();
    };
    await act(refreshSharing);
    await open("/together?from=ana");
    expect(
      await screen.findByText(/^Account code K7F2-9QD4\. If you don’t know them/),
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Report or block" })).toBeOnTheScreen();
    await press("Share a table with Ana Reed");
    await press("Done");
    await waitFor(() => expect(sent("POST", "/sharing/requests/ana/yes")).toHaveLength(1));
    expect(await screen.findByText("Share 1 earlier visit with Ana?")).toBeOnTheScreen();
    expect(seenBy()).toEqual([[]]);
  });
});

describe("a visit goes only to whoever said yes to the invite it was sent from", () => {
  const visits: string[] = [];
  const bo = { ...ana, id: "bo", name: "Ana Bell", code: "R6DN-4WX9", names: ["Ana"] };
  /** Who sees the first visit, and who sees the second. */
  const seen = () =>
    visits.map((id) =>
      (readEntries().find(({ visit }) => visit.id === id)?.visit.sharedWith ?? []).map(
        (one) => one.id,
      ),
    );
  const answersWith = async (...people: object[]) => {
    sharing.people = people.map((one) => ({ ...one, ...both }));
    await act(refreshSharing);
  };
  beforeEach(async () => {
    visited("Noodle Arch", "2026-03-02", ["Ana"]);
    visits.splice(0, 2, ...readEntries().map(({ visit }) => visit.id));
    await signedIn();
    await open("/");
  });

  it("keeps two invites to people of one name apart", async () => {
    await act(async () => inviteFrom(visits[0]!, "first"));
    await act(async () => inviteFrom(visits[1]!, "second"));
    await answersWith({ ...ana, invite: "first" });
    expect(seen()).toEqual([["ana"], []]);
    // The name is taken on this phone by now. The second one is still theirs.
    await answersWith({ ...ana, invite: "first" }, { ...bo, invite: "second" });
    expect(seen()).toEqual([["ana"], ["bo"]]);
  });

  it("shares nothing with someone else who gets the name while it waits", async () => {
    await act(async () => inviteFrom(visits[0]!, "first"));
    await answersWith({ ...bo, names: ["Bell"] });
    answers["PUT /sharing/people/bo"] = () => {
      Object.assign(sharing, { people: [{ ...bo, ...both }] });
      return done();
    };
    await act(() => setNames("bo", ["Bell", "Ana"]));
    expect(seen()).toEqual([[], []]);
    await answersWith(bo, { ...ana, invite: "first" });
    expect(seen()).toEqual([["ana"], []]);
  });

  it("shares nothing with someone new whose account that name stands for", async () => {
    sharing.linked = [{ id: "bo", names: ["Ana"] }];
    await act(refreshSharing);
    await act(async () => inviteFrom(visits[0]!, "first"));
    answers["PUT /sharing/people/bo"] = () => {
      Object.assign(sharing, { people: [{ ...bo, ...both }] });
      return done();
    };
    await answersWith({ ...bo, names: [] });
    expect(sent("PUT", "/sharing/people/bo")).toEqual([{ names: ["Ana"] }]);
    expect(seen()).toEqual([[], []]);
  });

  it("shares both visits when one person was asked from both", async () => {
    await act(async () => {
      for (const visitId of visits) {
        const id = inviteId("K7F2-9QD4");
        noteInvited({ id, name: "Ana", by: "request", to: "K7F2-9QD4" });
        inviteToVisit(visitId, [id]);
      }
    });
    expect(inviteId("R6DN-4WX9")).not.toBe(inviteId("K7F2-9QD4"));
    await answersWith({ ...ana, invite: inviteId("K7F2-9QD4") });
    expect(seen()).toEqual([["ana"], ["ana"]]);
  });

  it("leaves out a visit that lost the name, or shows it to somebody else by it", async () => {
    await act(async () => inviteFrom(visits[0]!, "first"));
    await act(async () => inviteFrom(visits[1]!, "first"));
    await answersWith(bo);
    const { visit } = readEntries().find((one) => one.visit.id === visits[0])!;
    await act(async () => {
      shareEarlier([visits[1]!], { ...bo, ...both });
      changeVisit(visit.id, { ...visit, people: ["Kit"], removedPhotos: [], newPhotos: [] });
    });
    await answersWith(bo, { ...ana, invite: "first" });
    expect(seen()).toEqual([[], ["bo"]]);
  });

  it("shares nothing after a yes to somebody else on another phone", async () => {
    await act(async () => inviteFrom(visits[0]!, "first"));
    await answersWith({ ...bo, invite: null });
    expect(seen()).toEqual([[], []]);
  });

  it("shares nothing when an older server doesn't say which invite it was", async () => {
    await act(async () => inviteFrom(visits[0]!, "first"));
    await answersWith(ana);
    expect(seen()).toEqual([[], []]);
  });
});

describe("account codes", () => {
  it("says the same for each code, and says when there were too many", async () => {
    await signedIn();
    await open("/your-table");
    await press("Add to your table");
    await press("They have TasteDiary");
    expect(screen.getByRole("button", { name: "Send request" })).toBeDisabled();
    const type = (text: string) =>
      fireEvent.changeText(screen.getByLabelText("Their account code"), text);
    await type("k7f2 9qd4");
    await press("Send request");
    expect(await screen.findByText(/^If that code is right/)).toBeOnTheScreen();
    answers["POST /sharing/codes"] = () =>
      Response.json({ error: "too_many_codes" }, { status: 429 });
    await press("Try another code");
    await type("2222-2222");
    await press("Send request");
    expect(await screen.findByText(/tried ten codes today/)).toBeOnTheScreen();
  });

  it("shows your own, and asks whoever's was scanned once you say so", async () => {
    await signedIn();
    await open("/your-table");
    await press("Your code, or scan someone’s");
    expect(await screen.findByLabelText("Your account code, to scan")).toBeOnTheScreen();
    expect(screen.getByText("R6DN-4WX9")).toBeOnTheScreen();
    await press("Scan someone’s code");
    const camera = screen.getByTestId("scanner");
    await act(async () => camera.props.onBarcodeScanned({ data: "https://example.com" }));
    expect(screen.getByText(/isn’t a TasteDiary account code/)).toBeOnTheScreen();
    await act(async () => {
      camera.props.onBarcodeScanned({ data: "K7F2-9QD4" });
      camera.props.onBarcodeScanned({ data: "K7F2-9QD4" });
    });
    expect(screen.getByLabelText("Their account code").props.value).toBe("K7F2-9QD4");
    expect(sent("POST", "/sharing/codes")).toEqual([]);
    await press("Send request");
    await screen.findByText(/^If that code is right/);
    expect(sent("POST", "/sharing/codes")).toEqual([{ code: "K7F2-9QD4", names: [], meals: true }]);
  });

  it("reads a code or a link to a table, and nothing else", () => {
    expect(codeIn(" k7f2-9qd4 ")).toBe("K7F2-9QD4");
    for (const text of ["K7F2-9QD", "K7F2-9QDL", "K7F2-9QD45", ""])
      expect(codeIn(text)).toBeUndefined();
    expect(scanned("K7F2-9QD4")).toEqual({ code: "K7F2-9QD4" });
    for (const address of [serverAddress, placesAddress])
      expect(scanned(`${address}/together#ab_c-1`)).toEqual({ invite: "ab_c-1" });
    // Only our own servers make them.
    for (const text of [
      "https://example.com/together#abc",
      `${serverAddress}.example.com/together#abc`,
      `https://example.com/${serverAddress}/together#abc`,
    ])
      expect(scanned(text)).toBeUndefined();
    for (const text of [`${serverAddress}/join#abc`, "hello", "http://x.example/together#a"])
      expect(scanned(text)).toBeUndefined();
  });
});

it("says what a yes would share", () => {
  expect(invitedWords([], undefined, true)).toBeUndefined();
  expect(invitedWords(["Ana"], "Tom will see this visit.", false)).toBe(
    "Tom will see this visit. If Ana says yes, Ana will too, and you see each other’s average scores.",
  );
  expect(invitedWords(["Ana", "Kit"], undefined, false)).toMatch(
    /^If Ana and Kit say yes.*can’t see it here\.$/,
  );
});
