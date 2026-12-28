import { Resolver } from "node:dns/promises";
import { request as plainRequest } from "node:http";
import { Agent as SecureAgent, request as secureRequest } from "node:https";
import { BlockList } from "node:net";
import type { Readable } from "node:stream";
import { createSecureContext } from "node:tls";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { webAddress } from "./links.ts";

// Opens a page that a stranger chose. It only ever reads, from public addresses, a limited amount and for
// a limited time. Nothing it reads is run or trusted.

/** Generic on purpose: it says that this is a program, and nothing about whose. */
const userAgent = "Mozilla/5.0 (compatible; LinkCheck/1.0)";
/** The name that a site's robots.txt can use for it. */
export const robotName = "linkcheck";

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

/** One set of trusted certificates for all: reading them again for each site took most of the time. */
const secureAgent = new SecureAgent({ keepAlive: false, secureContext: createSecureContext() });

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
    const fail = (why: string) => reject(new NoPage("failed", why));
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
        const { statusCode: status = 0, headers } = response;
        const finish = (body: string) => {
          clearTimeout(limit);
          resolve({ status, headers, body });
          asked.destroy();
        };
        const isText = /^\s*(text\/|application\/(xhtml|json|xml))/i.test(
          headers["content-type"] ?? "text/html",
        );
        const isRedirect = status >= 300 && status < 400;
        if (!isText || isRedirect) return finish("");
        const body = unpacked(response, headers["content-encoding"]);
        const chunks: Buffer[] = [];
        let size = 0;
        const text = () => new TextDecoder().decode(Buffer.concat(chunks).subarray(0, mostBytes));
        body.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size >= mostBytes) finish(text());
        });
        body.on("end", () => finish(text()));
        // Half a page still says that the site works.
        const stopped = () => (size > 0 ? finish(text()) : fail("broken answer"));
        body.on("error", stopped);
        response.on("error", stopped);
        response.on("aborted", stopped);
      },
    );
    const limit = setTimeout(() => {
      fail("too slow");
      asked.destroy();
    }, wholeRequest);
    asked.on("timeout", () => {
      fail("no answer");
      asked.destroy();
    });
    asked.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(limit);
      const why = error.code ?? "no connection";
      reject(new NoPage(phonesCope.test(why) ? "refused" : "failed", why));
    });
    asked.end();
  });
}

function unpacked(response: Readable, encoding = ""): Readable {
  const by = { gzip: createGunzip, br: createBrotliDecompress, deflate: createInflate }[
    encoding.trim().toLowerCase()
  ];
  return by ? response.pipe(by()) : response;
}

/** Where a redirect leads, if that is an ordinary web address. */
export function redirectOf({ status, headers }: Answer, from: string) {
  const { location } = headers;
  if (status < 300 || status >= 400 || typeof location !== "string") return undefined;
  return webAddress(location, from);
}
