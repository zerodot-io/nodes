// SPDX-License-Identifier: AGPL-3.0-only
import dns from "node:dns/promises";
import { isIP } from "node:net";

/** The most bytes that the node downloads for an upload from a URL. */
export const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;
/** The most redirects that the node follows. */
export const MAX_REDIRECTS = 5;

/** The four numbers of an IPv4 address, or null. */
function v4Parts(ip: string): number[] | null {
  const parts = ip.split(".").map(Number);
  return parts.length === 4 && parts.every((part) => Number.isInteger(part)) ? parts : null;
}

function blockedV4(ip: string): boolean {
  const parts = v4Parts(ip);
  if (!parts) return true;
  const [a = 0, b = 0] = parts;
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // shared address space
    (a === 169 && b === 254) || // link-local, and the cloud metadata address
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224 // multicast, reserved, and broadcast
  );
}

/** The IPv4 address inside an IPv4-mapped IPv6 address (`::ffff:a.b.c.d` or `::ffff:hhhh:hhhh`). */
function mappedV4(ip: string): string | null {
  const dotted = /^(?:0*:)*:?ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (dotted?.[1]) return dotted[1];
  const hex = /^(?:0*:)*:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
  if (hex?.[1] && hex[2]) {
    const high = Number.parseInt(hex[1], 16);
    const low = Number.parseInt(hex[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return null;
}

/** True for an address that a server must not call: loopback, private, link-local, and so on. */
export function isBlockedAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  const kind = isIP(ip);
  if (kind === 4) return blockedV4(ip);
  if (kind !== 6) return true;
  const mapped = mappedV4(ip);
  if (mapped) return blockedV4(mapped);
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  const first = Number.parseInt(lower.split(":")[0] || "0", 16);
  return (
    (first & 0xfe00) === 0xfc00 || // fc00::/7
    (first & 0xffc0) === 0xfe80 || // fe80::/10
    (first & 0xff00) === 0xff00 // multicast
  );
}

export type Resolve = (host: string) => Promise<{ address: string }[]>;

const defaultResolve: Resolve = (host) => dns.lookup(host, { all: true });

/** Checks the scheme and the host of an address. The host must not point to a private network. */
export async function checkPublicUrl(url: URL, resolve: Resolve = defaultResolve): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error('Strapi upload: "fileUrl" must start with https:// or http://');
  }
  if (url.username || url.password) {
    throw new Error('Strapi upload: "fileUrl" must not have a user name or a password');
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const refuse = () =>
    new Error('Strapi upload: "fileUrl" points to a private or local address. The node refuses it');
  if (isIP(host)) {
    if (isBlockedAddress(host)) throw refuse();
    return;
  }
  let found: { address: string }[];
  try {
    found = await resolve(host);
  } catch {
    throw new Error('Strapi upload: the host of "fileUrl" was not found');
  }
  if (found.length === 0 || found.some((entry) => isBlockedAddress(entry.address))) throw refuse();
}

export type Downloaded = { bytes: Uint8Array; url: URL; contentType: string | undefined };

/**
 * Downloads a file. The node follows at most five redirects by hand, and checks the address
 * of each hop. It stops when the body is bigger than the limit.
 */
export async function downloadFile(
  start: string,
  signal: AbortSignal,
  resolve: Resolve = defaultResolve,
  maxBytes: number = MAX_DOWNLOAD_BYTES,
): Promise<Downloaded> {
  let url: URL;
  try {
    url = new URL(start);
  } catch {
    throw new Error('Strapi upload: "fileUrl" is not a valid address');
  }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await checkPublicUrl(url, resolve);
    const response = await fetch(url, { redirect: "manual", signal });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location) throw new Error("Strapi upload: a redirect has no location");
      try {
        url = new URL(location, url);
      } catch {
        throw new Error("Strapi upload: a redirect has a bad location");
      }
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Strapi upload: the file download failed (${response.status})`);
    }
    const declared = Number(response.headers.get("content-length"));
    if (declared > maxBytes) {
      await response.body?.cancel();
      throw new Error("Strapi upload: the file is too big");
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (response.body) {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error("Strapi upload: the file is too big");
        }
        chunks.push(value);
      }
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { bytes, url, contentType: response.headers.get("content-type") ?? undefined };
  }
  throw new Error("Strapi upload: the download has too many redirects");
}
