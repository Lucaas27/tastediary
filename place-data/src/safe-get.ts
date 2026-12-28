import { Resolver } from "node:dns/promises";
import { request as plainRequest, type IncomingMessage } from "node:http";
import { Agent as SecureAgent, request as secureRequest } from "node:https";
import { BlockList } from "node:net";
import type { Readable, Transform } from "node:stream";
import { createSecureContext } from "node:tls";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { webAddress } from "./links.ts";

// Opens a page that a stranger chose. It only ever reads, from public addresses, a limited amount and for
// a limited time. Nothing it reads is run or trusted.

/** Says whose program this is, and where to read what it does: server/src/bot-page.ts. */
const userAgent = "Mozilla/5.0 (compatible; TasteDiaryBot/1.0; +https://tastediary.app/bot)";
/** The name that a site's robots.txt can use for it. */
export const robotName = "tastediarybot";

const seconds = 1000;
const silence = 10 * seconds;
const wholeRequest = 20 * seconds;
const mostBytes = 1024 * 1024;

const notPublic = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  // Where a machine in a cloud asks about itself.
  ["169.254.0.0", 16],
  ["168.63.129.16", 32],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  // Multicast, reserved and broadcast.
  ["224.0.0.0", 3],
] as const) {
  notPublic.addSubnet(network, bits);
}

export const isPublic = (address: string) => !notPublic.check(address);

/** Why there is no page. `gone` is only for a name that no longer exists, `refused` for one that works. */
export type Trouble = "gone" | "failed" | "unsafe" | "refused";

/** A certificate with a part missing, which a phone looks up by itself. */
const phonesCope = /^UNABLE_TO_(VERIFY_LEAF_SIGNATURE|GET_ISSUER_CERT(_LOCALLY)?)$/;

export class NoPage extends Error {
  trouble: Trouble;
  constructor(trouble: Trouble, why: string) {
    super(why);
    this.trouble = trouble;
  }
}

const resolver = new Resolver({ timeout: 4 * seconds, tries: 3 });

export type Lookup = (host: string) => Promise<string[]>;

/**
 * One set of trusted certificates for all: reading them again for each site took most of the time. It
 * remembers enough sites to greet each one fully only once, although hundreds are open.
 */
const secureAgent = new SecureAgent({
  keepAlive: false,
  secureContext: createSecureContext(),
  maxCachedSessions: 1000,
});

/** Asks for IPv4 only: GitHub's machines have nothing else. */
export const lookUp: Lookup = (host) => resolver.resolve4(host);

/** The one address to connect to. Every address of the name must be public. */
export async function publicAddressOf(host: string, look: Lookup = lookUp) {
  const found = await look(host).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOTFOUND") throw new NoPage("gone", "no such name");
    // It exists without an IPv4 address, or whoever answers for it is having a bad day.
    throw new NoPage("failed", error.code ?? "no answer");
  });
  if (found.length === 0) throw new NoPage("failed", "no address");
  if (!found.every(isPublic)) throw new NoPage("unsafe", "not a public address");
  return found[0]!;
}

export type Answer = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  /** Only for text, and only its start when it is long. */
  body: string;
};

/**
 * One request, following nothing. The connection goes to `address`, already looked up and checked, so a
 * name can't point somewhere else by the time we connect.
 */
export function getOnce(url: string, address: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    let body: Readable | undefined;
    let isOver = false;
    /** Stops reading and unpacking at once: a small answer can unpack into gigabytes. */
    const end = (tell: () => void) => {
      if (isOver) return;
      isOver = true;
      clearTimeout(limit);
      tell();
      asked.destroy();
      body?.destroy();
    };
    const fail = (why: string, trouble: Trouble = "failed") =>
      end(() => reject(new NoPage(trouble, why)));

    const read = (response: IncomingMessage) => {
      const { statusCode: status = 0, headers } = response;
      const finish = (text: string) => end(() => resolve({ status, headers, body: text }));
      const isText = /^\s*(text\/|application\/(xhtml|json|xml))/i.test(
        headers["content-type"] ?? "text/html",
      );
      const isRedirect = status >= 300 && status < 400;
      if (!isText || isRedirect) return finish("");
      const chunks: Buffer[] = [];
      let size = 0;
      const text = () => new TextDecoder().decode(Buffer.concat(chunks).subarray(0, mostBytes));
      // Half a page still says that the site works.
      const stopped = () => (size > 0 ? finish(text()) : fail("broken answer"));
      response.on("error", stopped);
      response.on("aborted", stopped);
      body = unpacked(response, headers["content-encoding"]);
      body.on("error", stopped);
      body.on("data", (chunk: Buffer) => {
        if (isOver) return;
        chunks.push(chunk);
        size += chunk.length;
        if (size >= mostBytes) finish(text());
      });
      body.on("end", () => finish(text()));
    };

    const isSecure = url.startsWith("https:");
    const send = isSecure ? secureRequest : plainRequest;
    const asked = send(
      url,
      {
        agent: isSecure && secureAgent,
        family: 4,
        lookup: (_host, options, done) => {
          if (options.all) done(null, [{ address, family: 4 }]);
          else done(null, address, 4);
        },
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.5",
          "Accept-Language": "en-GB,en;q=0.8",
          "Accept-Encoding": "gzip, br",
        },
        maxHeaderSize: 32 * 1024,
        timeout: silence,
      },
      (response) => {
        // An error thrown in here would end the whole program.
        try {
          read(response);
        } catch {
          fail("broken answer");
        }
      },
    );
    const limit = setTimeout(() => fail("too slow"), wholeRequest);
    asked.on("timeout", () => fail("no answer"));
    asked.on("error", (error: NodeJS.ErrnoException) => {
      const why = error.code ?? "no connection";
      fail(why, phonesCope.test(why) ? "refused" : "failed");
    });
    asked.end();
  });
}

/** A `Map`, because the name of the packing comes from a stranger. */
const unpackers = new Map<string, () => Transform>([
  ["gzip", createGunzip],
  ["br", createBrotliDecompress],
  ["deflate", createInflate],
]);

function unpacked(response: Readable, encoding = ""): Readable {
  const by = unpackers.get(encoding.trim().toLowerCase());
  return by ? response.pipe(by()) : response;
}

/** Where a redirect leads, if that is an ordinary web address. */
export function redirectOf({ status, headers }: Answer, from: string) {
  const { location } = headers;
  if (status < 300 || status >= 400 || typeof location !== "string") return undefined;
  return webAddress(location, from);
}
