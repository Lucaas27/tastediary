import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { reloadPlaces, saveVisit } from "../src/places";
import { readSharing, refreshSharing } from "../src/sharing";
import { signOutAndClear } from "../src/sync";

/** A stand-in for our server. Each answer is worked out when it is asked for. */
let answers: Record<string, () => Response | Promise<Response>>;
let asked: { method: string; path: string; body: unknown }[];
const done = () => new Response(null, { status: 204 });
const refused = (error: string) => Response.json({ error }, { status: 409 });
const nobody = { people: [], requests: [], asked: [], links: 0, hidden: [] };
const sam = { id: "sam", name: "Sam", code: "ABCD-EFGH", photo: null };
const code = "a-code";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const header = (name: string | RegExp) => screen.findByRole("header", { name });
const sent = (method: string, path: string) =>
  asked.filter((one) => one.method === method && one.path === path).map(({ body }) => body);
const eaten = (...people: string[]) =>
  saveVisit({
    place: { name: "Corner Cup", kind: "Coffee" },
    score: 7,
    visitedOn: "2026-03-02",
    people,
  });
const signedIn = () => act(async () => void (await signIn("apple")));

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  asked = [];
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () =>
      Response.json({
        key: "secret-key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: ["apple"] },
      }),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists: [], invitations: [] }),
    "GET /sharing": () => Response.json(nobody),
    "POST /sharing/look": () => Response.json({ from: "Sam", meals: true }),
    "POST /sharing/join": () => {
      answers["GET /sharing"] = () => Response.json({ ...nobody, people: [{ ...sam, names: [] }] });
      return Response.json({ id: "sam" });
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
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

it("says what both will see and never see, and shares only after a yes", async () => {
  await signedIn();
  await open(`https://tastediary.app/together#${code}`);
  await header("Sam wants to share a table with you");
  expect(
    screen.getByText("Each other’s average score for every place, and new ones as you go"),
  ).toBeOnTheScreen();
  expect(
    screen.getByText(
      "The visits you tag each other in: the place, day, score, dishes and how they were, photos, and who was there",
    ),
  ).toBeOnTheScreen();
  expect(screen.getByText("Prices, or notes you keep to yourself")).toBeOnTheScreen();
  expect(screen.getByText(/^Everyone tagged in a visit sees it\./)).toBeOnTheScreen();
  expect(sent("POST", "/sharing/join")).toEqual([]);
  // Nobody in the diary has a name like it, so nothing is asked.
  await press("Share a table with Sam");
  await waitFor(() => expect(screen).toHavePathname("/with"));
  expect(sent("POST", "/sharing/join")).toEqual([{ code, names: ["Sam"], meals: true }]);
  expect(readSharing().people).toHaveLength(1);
});

it("says nothing of meals for an invite that is only about scores", async () => {
  answers["POST /sharing/look"] = () => Response.json({ from: "Sam", meals: false });
  await signedIn();
  await open(`/together?code=${code}`);
  await header("Sam wants to share scores with you");
  expect(screen.getByText("Visits, photos, notes or prices")).toBeOnTheScreen();
  expect(screen.queryByText(/meals/)).toBeNull();
  await press("Share scores with Sam");
  await waitFor(() => expect(sent("POST", "/sharing/join")).toEqual([{ code, names: ["Sam"] }]));
});

it("knows that a yes to meals worked, from someone they share scores with already", async () => {
  const scores = { ...sam, names: ["Sam"], meals: { mine: false, theirs: false }, agreement: null };
  answers["GET /sharing"] = () => Response.json({ ...nobody, people: [scores] });
  await signedIn();
  await open(`/together?code=${code}`);
  answers["POST /sharing/join"] = () => {
    const people = [{ ...scores, meals: { mine: true, theirs: true }, agreement: "key" }];
    answers["GET /sharing"] = () => Response.json({ ...nobody, people });
    throw new Error("lost");
  };
  await press("Share a table with Sam");
  expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
  answers["POST /sharing/join"] = () => refused("no_invitation");
  await press("Share a table with Sam");
  await waitFor(() => expect(screen).toHavePathname("/with"));
});

it("asks which names they are only when some are alike, and takes more than one", async () => {
  await signedIn();
  eaten("Sam", "Priya");
  eaten("Sammy");
  eaten("Samantha");
  await open(`/together?code=${code}`);
  await press("Share a table with Sam");
  await header("Which of these are Sam?");
  expect(sent("POST", "/sharing/join")).toEqual([]);
  expect(screen.queryByText("Priya")).toBeNull();
  const box = (name: RegExp) => screen.getByRole("checkbox", { name });
  expect(box(/^Sam,/)).toBeChecked();
  expect(box(/^Sammy,/)).not.toBeChecked();
  await fireEvent.press(box(/^Sammy,/));
  await press("Done");
  await waitFor(() => expect(sent("POST", "/sharing/join")).toHaveLength(1));
  expect(sent("POST", "/sharing/join")).toEqual([{ code, names: ["Sam", "Sammy"], meals: true }]);
});

it("doesn't join them to the same name in the diary when it is somebody else", async () => {
  await signedIn();
  eaten("Sam");
  await open(`/together?code=${code}`);
  await press("Share a table with Sam");
  await press("None of these");
  await waitFor(() =>
    expect(sent("POST", "/sharing/join")).toEqual([{ code, names: [], meals: true }]),
  );
});

it("can't be done without a name picked, unless it is none of them", async () => {
  await signedIn();
  eaten("Sam");
  await open(`/together?code=${code}`);
  await press("Share a table with Sam");
  await fireEvent.press(await screen.findByRole("checkbox", { name: /^Sam,/ }));
  expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
});

it("comes back after signing in", async () => {
  await open(`/together?code=${code}`);
  await header("Sam wants to share a table with you");
  await press("Sign in to share");
  await press("Sign in with Apple");
  expect(await screen.findByRole("button", { name: "Share a table with Sam" })).toBeOnTheScreen();
  expect(screen).toHavePathname("/together");
});

it("says no without telling the server anything", async () => {
  await signedIn();
  await open(`/together?code=${code}`);
  await header("Sam wants to share a table with you");
  await press("Not now");
  expect(screen).toHavePathname("/");
  expect(sent("POST", "/sharing/join")).toEqual([]);
});

it("explains an invite that is over, that has no code, or that is their own", async () => {
  await signedIn();
  await open("/together");
  expect(await header("This invite doesn’t work any more")).toBeOnTheScreen();
  await open(`/together?code=${code}`);
  answers["POST /sharing/join"] = () => refused("own_invitation");
  await press("Share a table with Sam");
  expect(await screen.findByRole("alert")).toHaveTextContent(/your own invite/);
  answers["POST /sharing/join"] = () => refused("no_invitation");
  await press("Share a table with Sam");
  expect(await header("This invite doesn’t work any more")).toBeOnTheScreen();
});

it("tries again without signal", async () => {
  delete answers["POST /sharing/look"];
  await open(`/together?code=${code}`);
  await header("Your invite didn’t open");
  answers["POST /sharing/look"] = () => Response.json({ from: "Sam", meals: true });
  await press("Try again");
  expect(await header("Sam wants to share a table with you")).toBeOnTheScreen();
});

it("answers a request from someone in a list, without a code", async () => {
  await signedIn();
  answers["GET /sharing"] = () => Response.json({ ...nobody, requests: [{ ...sam, meals: true }] });
  await act(refreshSharing);
  answers["POST /sharing/requests/sam/yes"] = done;
  await open("/together?from=sam");
  await press("Share a table with Sam");
  await waitFor(() => expect(screen).toHavePathname("/with"));
  expect(sent("POST", "/sharing/requests/sam/yes")).toEqual([{ names: ["Sam"], meals: true }]);
  expect(sent("POST", "/sharing/look")).toEqual([]);
});

it("explains a request that was taken back", async () => {
  await signedIn();
  await open("/together?from=sam");
  expect(await header("This request isn’t there any more")).toBeOnTheScreen();
});

it("knows that it worked when only the answer to the yes was lost", async () => {
  await signedIn();
  await open(`/together?code=${code}`);
  const works = answers["POST /sharing/join"]!;
  answers["POST /sharing/join"] = () => {
    void works();
    throw new Error("lost");
  };
  await press("Share a table with Sam");
  expect(await screen.findByRole("alert")).toHaveTextContent(/no connection/);
  answers["POST /sharing/join"] = () => refused("no_invitation");
  await press("Share a table with Sam");
  await waitFor(() => expect(screen).toHavePathname("/with"));
});

it("doesn't take somebody already shared with for the one who sent a dead invite", async () => {
  answers["GET /sharing"] = () =>
    Response.json({ ...nobody, people: [{ ...sam, id: "kim", name: "Kim", names: [] }] });
  await signedIn();
  await open(`/together?code=${code}`);
  answers["POST /sharing/join"] = () => refused("no_invitation");
  await press("Share a table with Sam");
  expect(await header("This invite doesn’t work any more")).toBeOnTheScreen();
});

it("doesn't give a second Sam the name of the first", async () => {
  answers["GET /sharing"] = () =>
    Response.json({ ...nobody, people: [{ ...sam, id: "other", names: ["Sam"] }] });
  await signedIn();
  await open(`/together?code=${code}`);
  await press("Share a table with Sam");
  await waitFor(() =>
    expect(sent("POST", "/sharing/join")).toEqual([{ code, names: [], meals: true }]),
  );
});

it("can be left from the question about names", async () => {
  await signedIn();
  eaten("Sam");
  await open(`/together?code=${code}`);
  await press("Share a table with Sam");
  await header("Which of these are Sam?");
  await press("Not now");
  expect(await header("Sam wants to share a table with you")).toBeOnTheScreen();
  expect(sent("POST", "/sharing/join")).toEqual([]);
});
