import { act, renderHook } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { block, leaveBehind } from "../src/safety";
import {
  answerRequest,
  askToShare,
  hideScore,
  joinSharing,
  lookAtInvite,
  makeInvite,
  nameOnPhone,
  readSharing,
  refreshAverages,
  refreshSharing,
  setNames,
  stopInvites,
  stopSharing,
  useAverages,
} from "../src/sharing";
import { signOutAndClear } from "../src/sync";

/** A stand-in for our server. Each answer is worked out when it is asked for. */
let answers: Record<string, () => Response | Promise<Response>>;
let asked: { method: string; path: string; body: unknown }[];
const done = () => new Response(null, { status: 204 });
const ana = { id: "ana", name: "Ana Reed", code: "ABCD-EFGH", photo: null, names: ["Ana"] };
const nobody = { people: [], requests: [], asked: [], links: 0, hidden: [] };

beforeEach(async () => {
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
    "GET /sharing": () => Response.json({ ...nobody, people: [ana], links: 2, hidden: ["p"] }),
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
  await act(async () => void (await signIn("apple")));
  asked = [];
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});
const sent = () => asked.filter(({ method }) => method !== "GET");

it("keeps the last answer without signal, and leaves nothing for the next person", async () => {
  await act(refreshSharing);
  delete answers["GET /sharing"];
  await expect(refreshSharing()).rejects.toThrow(/no connection/);
  expect(readSharing()).toMatchObject({ people: [ana], links: 2, hidden: ["p"] });
  await act(signOutAndClear);
  expect(readSharing()).toEqual(nobody);
});

it("shows someone without a name as Someone", async () => {
  answers["GET /sharing"] = () =>
    Response.json({
      ...nobody,
      people: [{ ...ana, name: null, names: [] }],
      requests: [{ id: "kim", name: null, code: null, photo: null }],
    });
  await act(refreshSharing);
  const { people, requests } = readSharing();
  expect([people[0]?.name, requests[0]?.name]).toEqual(["Someone", "Someone"]);
  expect(nameOnPhone(people[0]!)).toBe("Someone");
  expect(nameOnPhone(ana)).toBe("Ana");
});

it("puts the code of an invite after a #, and sends it back in a body", async () => {
  answers["POST /sharing/links"] = () => Response.json({ code: "abc" });
  let link = "";
  await act(async () => void (link = (await makeInvite(["Ana"])).link));
  expect(new URL(link)).toMatchObject({ pathname: "/together", hash: "#abc", search: "" });
  answers["POST /sharing/look"] = () => Response.json({ from: null });
  expect(await lookAtInvite("abc")).toEqual({ from: "Someone", meals: false });
  answers["POST /sharing/join"] = () => Response.json({ id: "ana" });
  await act(async () => expect(await joinSharing("abc", ["Ana"], false, [])).toBe("ana"));
  expect(sent()).toEqual([
    { method: "POST", path: "/sharing/links", body: { names: ["Ana"], meals: true } },
    { method: "POST", path: "/sharing/look", body: { code: "abc" } },
    { method: "POST", path: "/sharing/join", body: { code: "abc", names: ["Ana"] } },
  ]);
  expect(readSharing().people).toHaveLength(1);
});

it("asks, answers, changes names, hides a score and stops", async () => {
  for (const route of [
    "PUT /sharing/requests/ana",
    "POST /sharing/requests/ana/yes",
    "DELETE /sharing/requests/ana",
    "PUT /sharing/people/ana",
    "PUT /sharing/hidden",
    "DELETE /sharing/links",
    "DELETE /sharing/people/ana",
  ])
    answers[route] = done;
  await act(async () => {
    await askToShare("ana", ["Ana"]);
    await answerRequest("ana", { names: ["Ana"], meals: true });
    await answerRequest("ana");
    await setNames("ana", ["Ana", "Mum"]);
    await hideScore("place", true);
    await stopInvites();
    await stopSharing("ana");
  });
  expect(sent()).toEqual([
    { method: "PUT", path: "/sharing/requests/ana", body: { names: ["Ana"], meals: true } },
    { method: "POST", path: "/sharing/requests/ana/yes", body: { names: ["Ana"], meals: true } },
    { method: "DELETE", path: "/sharing/requests/ana", body: undefined },
    { method: "PUT", path: "/sharing/people/ana", body: { names: ["Ana", "Mum"] } },
    { method: "PUT", path: "/sharing/hidden", body: { place: "place", hidden: true } },
    { method: "DELETE", path: "/sharing/links", body: undefined },
    { method: "DELETE", path: "/sharing/people/ana", body: undefined },
  ]);
});

it("takes someone who was blocked away at once, even if the server can't be asked again", async () => {
  await act(refreshSharing);
  answers["PUT /blocks/ana"] = done;
  delete answers["GET /sharing"];
  delete answers["GET /lists"];
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  await act(async () => {
    await block("ana");
    await leaveBehind("ana");
  });
  expect(readSharing().people).toEqual([]);
});

it("doesn't call a change failed when only asking again afterwards did", async () => {
  await act(refreshSharing);
  answers["PUT /sharing/hidden"] = done;
  delete answers["GET /sharing"];
  await act(async () => void (await hideScore("place", true)));
  expect(sent()).toHaveLength(1);
});

it("gives a name to one person only, and leaves it with whoever had it", async () => {
  const two = (first: string[], second: string[]) => () =>
    Response.json({
      ...nobody,
      people: [
        { ...ana, id: "adam", name: "Adam", names: first },
        { ...ana, names: second },
      ],
    });
  answers["GET /sharing"] = two([], ["Ana"]);
  await act(refreshSharing);
  answers["GET /sharing"] = two(["ana ", "Adam"], ["Ana"]);
  await act(refreshSharing);
  expect(readSharing().people.map(({ names }) => names)).toEqual([["Adam"], ["Ana"]]);
});

it("keeps the same answer when nothing changed, so that nothing is worked out again", async () => {
  await act(refreshSharing);
  const before = readSharing();
  await act(refreshSharing);
  expect(readSharing()).toBe(before);
});

describe("averages around a town", () => {
  const leeds = { latitude: 53.8, longitude: -1.55, km: 5 };
  const day = 24 * 60 * 60 * 1000;
  const kept = () =>
    JSON.stringify(db.getAllSync("SELECT body FROM answers WHERE path = '/sharing/scores'"));
  beforeEach(async () => {
    answers["GET /sharing"] = () => Response.json({ ...nobody, people: [ana] });
    answers["POST /sharing/scores"] = () =>
      Response.json({ people: [{ id: "ana", places: [{ overtureId: "olive", score: 9 }] }] });
    await act(refreshSharing);
    await act(async () => refreshAverages(leeds));
  });

  it("stay on the phone, for when there is no signal", () => {
    expect(kept()).toContain("olive");
  });

  it("go after a week, although asking again fails", async () => {
    answers = {};
    jest.spyOn(Date, "now").mockReturnValue(new Date().getTime() + 8 * day);
    await act(async () => refreshAverages(leeds).catch(() => undefined));
    expect(kept()).not.toContain("olive");
  });

  it("aren't used once they are too old, even before anything is asked", async () => {
    const { result, rerender } = await renderHook(() => useAverages(leeds));
    expect(result.current).toHaveLength(1);
    jest.spyOn(Date, "now").mockReturnValue(new Date().getTime() + 8 * day);
    await rerender({});
    const later = await renderHook(() => useAverages(leeds));
    expect(later.result.current).toEqual([]);
  });

  it("find out first who still shares, in every town", async () => {
    answers["GET /sharing"] = () => Response.json(nobody);
    await act(async () => refreshAverages({ ...leeds, latitude: 51 }));
    expect(readSharing().people).toEqual([]);
    expect(kept()).not.toContain("olive");
  });
});
