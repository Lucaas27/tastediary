import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { looker } from "../src/look.ts";
import { getOnce, isPublic, NoPage, publicAddressOf, type Answer } from "../src/safe-get.ts";

type Pages = Record<string, Partial<Answer> | string>;

/** A made-up web: whole pages by address. A site without a robots.txt has none. */
function web(pages: Pages, names: Record<string, string[]> = {}) {
  const asked: string[] = [];
  let open = 0;
  let mostOpen = 0;
  const looks = looker({
    gap: 0,
    lookUp: async (host) => names[host] ?? ["93.184.216.34"],
    get: async (url) => {
      asked.push(url);
      mostOpen = Math.max(mostOpen, ++open);
      await new Promise((resolve) => setTimeout(resolve, 1));
      open--;
      const page = pages[url] ?? { status: 404 };
      const answer = typeof page === "string" ? { status: 200, body: page } : page;
      return { status: 200, headers: {}, body: "", ...answer };
    },
  });
  return { ...looks, asked, most: () => mostOpen };
}

const to = (location: string) => ({ status: 301, headers: { location } });

test("finds a website that works, its https address and its menu", async () => {
  const { lookAt } = web({
    "http://example.com/": to("https://www.example.com/"),
    "https://www.example.com/": `<a href="/menu">Menu</a>`,
    "https://www.example.com/menu": "Soup £5",
  });
  assert.deepEqual(await lookAt("http://example.com/"), {
    url: "http://example.com/",
    found: "works",
    to: "https://www.example.com/",
    menu: "https://www.example.com/menu",
  });
});

test("leaves out the menu of another business that took over the address", async () => {
  const { lookAt } = web({
    "https://old-name.example/": to("https://new-name.example/"),
    "https://new-name.example/": `<a href="/menu">Menu</a>`,
    "https://new-name.example/menu": "Soup £5",
    "https://moved.co.uk/": to("https://www.moved.com/"),
    "https://www.moved.com/": `<a href="/menu">Menu</a>`,
    "https://www.moved.com/menu": "Soup £5",
  });
  assert.equal((await lookAt("https://old-name.example/")).menu, undefined);
  assert.equal((await lookAt("https://moved.co.uk/")).menu, "https://www.moved.com/menu");
});

test("knows a place that moved to a name like its own, or to its page on a group's site", async () => {
  const { lookAt } = web({
    "https://oldbellpub.example/": to("https://oldbell-london.example/"),
    "https://oldbell-london.example/": `<a href="/menu">Menu</a>`,
    "https://oldbell-london.example/menu": "Soup £5",
    "https://theredfox.example/": to("https://group.example/pubs/the-red-fox"),
    "https://group.example/pubs/the-red-fox": `<a href="/menus">Menus</a>
      <a href="/pubs/the-red-fox/menu">Food menu</a>`,
    "https://group.example/menus": "Soup £5",
    "https://group.example/pubs/the-red-fox/menu": "Soup £5",
    "https://thebluecat.example/": to("https://group.example/pubs/the-blue-cat"),
    "https://group.example/pubs/the-blue-cat": `<a href="/menus">Menus</a>`,
  });
  const menuOf = async (url: string) => (await lookAt(url)).menu;
  assert.equal(await menuOf("https://oldbellpub.example/"), "https://oldbell-london.example/menu");
  assert.equal(
    await menuOf("https://theredfox.example/"),
    "https://group.example/pubs/the-red-fox/menu",
  );
  // Only the menus of the whole group.
  assert.equal(await menuOf("https://thebluecat.example/"), undefined);
});

test("takes a page called something else only if it shows a menu", async () => {
  const { lookAt } = web({
    "https://example.com/": `<a href="/food">Food</a>`,
    "https://example.com/food": "<p>Soup £5</p>".repeat(8),
    "https://example.org/": `<a href="/food">Food</a>`,
    "https://example.org/food": "We love food.",
    "https://example.net/": `<a href="/food">Food</a>`,
    "https://example.net/food": { status: 403 },
    "https://example.edu/": `<a href="/order">Order</a>`,
    "https://example.edu/order": to("https://example.edu/"),
  });
  assert.equal((await lookAt("https://example.com/")).menu, "https://example.com/food");
  for (const site of ["org", "edu"]) {
    const url = `https://example.${site}/`;
    assert.deepEqual(await lookAt(url), { url, found: "works" });
  }
  // It may have been one last month.
  assert.equal((await lookAt("https://example.net/")).isMenuUnsure, true);
});

test("leaves out a menu page with nothing on it but an error", async () => {
  const { lookAt } = web({
    "https://example.com/": `<a href="/menu">Menu</a>`,
    "https://example.com/menu": "Error",
    "https://example.org/": `<a href="/menu">Menu</a>`,
    "https://example.org/menu": `<script src="/app.js"></script>`,
  });
  assert.equal((await lookAt("https://example.com/")).menu, undefined);
  assert.equal((await lookAt("https://example.org/")).menu, "https://example.org/menu");
});

test("tries one address when the front page is drawn by a program, within robots.txt", async () => {
  const drawn = (name: string) =>
    `<script></script><div data-page="{&quot;component&quot;:&quot;${name}&quot;}"></div>`;
  const { lookAt, asked } = web({
    "https://example.com/": drawn("Home/index"),
    "https://example.com/menu": drawn("Menu/index"),
    "https://example.org/": drawn("Home/index"),
    "https://example.org/menu": drawn("Home/index"),
    "https://example.net/robots.txt": "User-agent: *\nDisallow: /menu",
    "https://example.net/": drawn("Home/index"),
  });
  assert.equal((await lookAt("https://example.com/")).menu, "https://example.com/menu");
  assert.equal((await lookAt("https://example.org/")).menu, undefined);
  assert.equal((await lookAt("https://example.net/")).menu, undefined);
  assert.ok(!asked.includes("https://example.net/menu"));
});

test("asks again for a name that got no answer", async () => {
  let asked = 0;
  const { addressOf } = looker({
    gap: 0,
    get: getOnce,
    lookUp: async () => {
      if (++asked === 1) throw Object.assign(new Error(), { code: "ETIMEOUT" });
      return ["93.184.216.34"];
    },
  });
  await assert.rejects(addressOf("example.com"));
  assert.equal(await addressOf("example.com"), "93.184.216.34");
  await addressOf("example.com");
  assert.equal(asked, 2);
});

test("leaves out a menu that a phone can't show", async () => {
  const { lookAt } = web({
    "https://example.com/": `<a href="/menu.zip">Menu</a>`,
    "https://example.com/menu.zip": { headers: { "content-type": "application/zip" } },
  });
  assert.equal((await lookAt("https://example.com/")).menu, undefined);
});

test("doesn't take another site's address, and leaves out a menu that is gone", async () => {
  const { lookAt } = web({
    "https://example.com/": to("https://example.org/"),
    "https://example.org/": `<a href="/menu">Menu</a><a href="/food-menu">Food menu</a>`,
    "https://example.org/food-menu": to("https://example.org/"),
  });
  assert.deepEqual(await lookAt("https://example.com/"), {
    url: "https://example.com/",
    found: "works",
  });
});

test("stays out where robots.txt says so, also after a redirect", async () => {
  const no = "User-agent: *\nDisallow: /";
  const { lookAt, asked } = web({
    "https://example.com/robots.txt": no,
    "https://example.org/": to("https://example.net/page"),
    "https://example.net/robots.txt": no,
    "https://example.edu/robots.txt": { status: 503 },
  });
  for (const site of ["com", "org"]) {
    assert.equal((await lookAt(`https://example.${site}/`)).found, "refused");
  }
  // In trouble as a whole, which is not the same as turning us down.
  assert.equal((await lookAt("https://example.edu/")).found, "failed");
  assert.ok(!asked.includes("https://example.com/"));
  assert.ok(!asked.includes("https://example.net/page"));
  assert.ok(!asked.includes("https://example.edu/"));
});

test("tells a site that turns programs down from one that is broken", async () => {
  const { lookAt } = web({
    "https://example.com/": { status: 403 },
    "https://example.org/": { status: 503, headers: { "cf-mitigated": "challenge" } },
    "https://example.gov/": { status: 202 },
    "https://example.net/": { status: 500 },
    "https://example.edu/": to("https://example.edu/"),
  });
  assert.equal((await lookAt("https://example.com/")).found, "refused");
  assert.equal((await lookAt("https://example.org/")).found, "refused");
  assert.equal((await lookAt("https://example.gov/")).found, "refused");
  assert.equal((await lookAt("https://example.net/")).found, "failed");
  assert.equal((await lookAt("https://example.edu/")).found, "failed");
});

test("never opens a private network, not even after a redirect", async () => {
  const { lookAt, asked } = web(
    {
      "https://example.com/": to("https://inside.example.com/secret"),
      "https://example.org/": to("http://169.254.169.254/latest"),
    },
    { "inside.example.com": ["10.0.0.7"], "mixed.example.com": ["93.184.216.34", "127.0.0.1"] },
  );
  assert.equal((await lookAt("https://example.com/")).found, "failed");
  assert.equal((await lookAt("https://mixed.example.com/")).found, "unsafe");
  assert.equal((await lookAt("https://example.org/")).found, "failed");
  assert.ok(!asked.some((url) => url.includes("inside") || url.includes("169.254")));
});

test("asks one site for one page at a time, and its robots.txt once", async () => {
  const urls = Array.from({ length: 6 }, (_, index) => `https://example.com/${index}`);
  const { lookAt, asked, most } = web(Object.fromEntries(urls.map((url) => [url, "Hello"])));
  await Promise.all(urls.map(lookAt));
  assert.equal(most(), 1);
  assert.equal(asked.filter((url) => url.endsWith("robots.txt")).length, 1);
});

test("asks one machine for two pages at a time, however many sites it has", async () => {
  const urls = Array.from({ length: 9 }, (_, index) => `https://site${index}.example/`);
  const { lookAt, most } = web(Object.fromEntries(urls.map((url) => [url, "Hello"])));
  await Promise.all(urls.map(lookAt));
  assert.equal(most(), 2);
});

test("knows which addresses are public", () => {
  for (const inside of [
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "168.63.129.16",
    "169.254.169.254",
    "172.31.0.1",
    "192.168.1.1",
    "224.0.0.1",
    "255.255.255.255",
  ]) {
    assert.ok(!isPublic(inside), inside);
  }
  assert.ok(isPublic("93.184.216.34"));
});

test("tells a name that no longer exists from one that has trouble", async () => {
  const failing = (code: string) => async () => {
    throw Object.assign(new Error(code), { code });
  };
  const trouble = (code: string) =>
    publicAddressOf("example.com", failing(code)).catch((error: NoPage) => error.trouble);
  assert.equal(await trouble("ENOTFOUND"), "gone");
  assert.equal(await trouble("ESERVFAIL"), "failed");
  assert.equal(await trouble("ENODATA"), "failed");
});

test("blames a website only for its own name", async () => {
  const gone = async (host: string) => {
    if (host === "example.com") return ["93.184.216.34"];
    throw Object.assign(new Error("gone"), { code: "ENOTFOUND" });
  };
  const get = async (): Promise<Answer> => ({ body: "", ...to("https://nobody.example/") });
  const { lookAt } = looker({ gap: 0, lookUp: gone, get });
  assert.equal((await lookAt("https://example.com/")).found, "failed");
  assert.equal((await lookAt("https://nobody.example/")).found, "gone");
});

test("says when a menu is there but couldn't be opened", async () => {
  const pages: Pages = { "https://example.com/": `<a href="/menu">Menu</a>` };
  const look = async (menu: Partial<Answer>) =>
    web({ ...pages, "https://example.com/menu": menu }).lookAt("https://example.com/");
  assert.equal((await look({ status: 503 })).isMenuUnsure, true);
  assert.equal((await look({ status: 404 })).isMenuUnsure, undefined);
});

test("goes on after a page that breaks our own code", async () => {
  const { lookAt } = looker({
    gap: 0,
    lookUp: async () => ["93.184.216.34"],
    get: async () => {
      throw new RangeError("our mistake");
    },
  });
  assert.equal((await lookAt("https://example.com/")).found, "unsure");
});

test("doesn't keep the pages it has read", async () => {
  const kept: WeakRef<Answer>[] = [];
  const looks = looker({
    gap: 0,
    lookUp: async () => ["93.184.216.34"],
    get: async () => {
      const answer: Answer = { status: 200, headers: {}, body: "Hello" };
      kept.push(new WeakRef(answer));
      return answer;
    },
  });
  await looks.lookAt("https://example.com/");
  await new Promise((resolve) => setTimeout(resolve, 10));
  setFlagsFromString("--expose-gc");
  (runInNewContext("gc") as () => void)();
  assert.ok(kept.length > 0);
  assert.deepEqual(
    kept.filter((one) => one.deref()),
    [],
  );
  assert.ok(looks);
});

/** A real server on this computer, to try the real request on. */
async function serve(t: TestContext, answer: RequestListener) {
  const server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.closeAllConnections());
  t.after(() => server.close());
  return `http://example.com:${(server.address() as AddressInfo).port}/`;
}

test("connects to the checked address, says nothing about us and unpacks the page", async (t) => {
  let headers: Record<string, unknown> = {};
  const url = await serve(t, (request, response) => {
    ({ headers } = request);
    response.writeHead(200, { "Content-Type": "text/html", "Content-Encoding": "gzip" });
    response.end(gzipSync("<p>Hello</p>"));
  });
  const { status, body } = await getOnce(url, "127.0.0.1");
  assert.deepEqual([status, body], [200, "<p>Hello</p>"]);
  assert.equal(headers["user-agent"], "Mozilla/5.0 (compatible; LinkCheck/1.0)");
});

test("stops reading a page that never ends, also a packed one", async (t) => {
  const url = await serve(t, (_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html", "Content-Encoding": "gzip" });
    response.end(gzipSync(Buffer.alloc(50 * 1024 * 1024, "a")));
  });
  assert.equal((await getOnce(url, "127.0.0.1")).body.length, 1024 * 1024);
});

test("doesn't download a file, and fails quietly without an answer", async (t) => {
  const pdf = await serve(t, (_request, response) => {
    response.writeHead(200, { "Content-Type": "application/pdf" });
    response.write("%PDF");
  });
  assert.equal((await getOnce(pdf, "127.0.0.1")).body, "");
  const hangsUp = await serve(t, (request) => request.socket.destroy());
  await assert.rejects(getOnce(hangsUp, "127.0.0.1"), { trouble: "failed" });
});

test("stops unpacking once it has enough", async (t) => {
  const packed = brotliCompressSync(Buffer.alloc(300 * 1024 * 1024), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 1 },
  });
  const url = await serve(t, (_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html", "Content-Encoding": "br" });
    response.end(packed);
  });
  const before = process.memoryUsage().rss;
  await getOnce(url, "127.0.0.1");
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.ok(process.memoryUsage().rss - before < 100 * 1024 * 1024);
});

test("survives a packing that doesn't exist", async (t) => {
  const url = await serve(t, (_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html", "Content-Encoding": "constructor" });
    response.end("Hello");
  });
  assert.equal((await getOnce(url, "127.0.0.1")).body, "Hello");
});
