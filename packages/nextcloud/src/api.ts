// SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from "node:crypto";
import type { ResolvedCredential } from "@zerodot/node-sdk";
import { XMLParser } from "fast-xml-parser";

export const NEXTCLOUD_API_CREDENTIAL = "nextcloud.api";
export const NEXTCLOUD_OAUTH2_CREDENTIAL = "nextcloud.oauth2";

export const MAX_ITEMS = 10_000;

export type NextcloudAccess =
  | {
      mode: "basic";
      baseUrl: string;
      username: string;
      password: string;
      authHeader: string;
    }
  | {
      mode: "oauth2";
      baseUrl: string;
      accessToken: string;
      authHeader: string;
    };

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Normalizes and validates a Nextcloud server URL (self-hosted or managed). */
export function parseServerUrl(raw: unknown): string {
  const value = text(raw);
  if (!value) throw new Error('The credential has no "serverUrl"');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('"serverUrl" is not a valid address');
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error('"serverUrl" must start with http:// or https://');
  }
  return value.replace(/\/+$/, "");
}

/** Extracts validated connection settings from a Nextcloud credential. */
export function nextcloudAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): NextcloudAccess {
  if (!credential) throw new Error("The node needs a Nextcloud credential");
  const { type, data } = credential;
  const baseUrl = parseServerUrl(data.serverUrl);

  if (type === NEXTCLOUD_OAUTH2_CREDENTIAL) {
    const accessToken = text(data.accessToken);
    if (!accessToken) {
      throw new Error("The OAuth2 credential has no access token. Connect the Nextcloud account");
    }
    return { mode: "oauth2", baseUrl, accessToken, authHeader: `Bearer ${accessToken}` };
  }

  if (type === NEXTCLOUD_API_CREDENTIAL) {
    const username = text(data.username);
    const password =
      typeof data.password === "string" && data.password !== "" ? data.password : undefined;
    if (!username) throw new Error('The credential has no "username"');
    if (!password) throw new Error('The credential has no "password"');
    const authHeader = `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`;
    return { mode: "basic", baseUrl, username, password, authHeader };
  }

  throw new Error(`Unsupported credential type "${type}" for Nextcloud`);
}

// ---------------------------------------------------------------------------------------------
// Errors & timeouts

const HINTS: Record<number, string> = {
  401: "Nextcloud did not accept the credential. Check the user name, app password, or OAuth2 connection",
  403: "The account does not have permission for this action",
  404: "Nextcloud did not find the path or resource",
  409: "Conflict: the target already exists or a parent folder is missing",
  412: "Precondition failed: the destination already exists and overwrite is off",
  423: "The file or folder is locked",
  429: "Nextcloud limits the requests. Try again later",
  507: "Storage quota exceeded",
};

const xmlParser = new XMLParser({
  removeNSPrefix: true,
  parseTagValue: false,
  ignoreAttributes: true,
  trimValues: true,
});

export class NextcloudError extends Error {
  readonly status: number;
  readonly code: string | number | undefined;

  constructor(message: string, status: number, code?: string | number) {
    super(message);
    this.name = "NextcloudError";
    this.status = status;
    this.code = code;
  }
}

export function nextcloudErrorOf(
  action: string,
  status: number,
  detail?: string,
  code?: string | number,
): NextcloudError {
  const parts = [`Nextcloud ${action} failed (${status})`];
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new NextcloudError(parts.join(". "), status, code);
}

function parseErrorBody(raw: string): { detail?: string; code?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (isRecord(parsed)) {
        const ocs = isRecord(parsed.ocs) ? parsed.ocs : null;
        const meta = ocs && isRecord(ocs.meta) ? ocs.meta : null;
        const msg = text(meta?.message) ?? text(parsed.message);
        const code = meta?.statuscode !== undefined ? String(meta.statuscode) : undefined;
        return { detail: msg, code };
      }
    } catch {
      // Not valid JSON.
    }
  }
  if (trimmed.startsWith("<")) {
    try {
      const parsed = xmlParser.parse(trimmed) as {
        error?: { message?: unknown; exception?: unknown };
        ocs?: { meta?: { message?: unknown; statuscode?: unknown } };
      };
      const detail =
        text(parsed.error?.message) ??
        text(parsed.ocs?.meta?.message) ??
        text(parsed.error?.exception);
      const code =
        parsed.ocs?.meta?.statuscode !== undefined ? String(parsed.ocs.meta.statuscode) : undefined;
      return { detail, code };
    } catch {
      // Not valid XML.
    }
  }
  return { detail: trimmed.slice(0, 200) };
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

// ---------------------------------------------------------------------------------------------
// OCS REST API

export type OcsRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Path starting at `/ocs/...`, e.g. `/ocs/v2.php/apps/files_sharing/api/v1/shares`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  form?: Record<string, string | number | boolean | string[] | undefined>;
  action: string;
};

/** Encodes a single URL path segment safely. */
export const seg = (value: string): string => encodeURIComponent(value);

function buildFormBody(form: NonNullable<OcsRequest["form"]>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(form)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const entry of value) params.append(`${key}[]`, entry);
    } else {
      params.append(key, String(value));
    }
  }
  return params.toString();
}

/** Sends one OCS request and unwraps `ocs.data`. */
export async function callOcs(
  access: NextcloudAccess,
  request: OcsRequest,
  options: CallOptions,
): Promise<unknown> {
  const url = new URL(`${access.baseUrl}${request.path}`);
  url.searchParams.set("format", "json");
  if (request.query) {
    for (const [key, value] of Object.entries(request.query)) {
      if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = {
    Authorization: access.authHeader,
    "OCS-APIRequest": "true",
    Accept: "application/json",
  };

  let body: string | undefined;
  if (request.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = buildFormBody(request.form);
  }

  const response = await fetch(url, {
    method: request.method,
    headers,
    body,
    signal: requestSignal(options),
  });

  const rawText = await response.text();
  if (!response.ok) {
    const parsed = parseErrorBody(rawText);
    throw nextcloudErrorOf(request.action, response.status, parsed.detail, parsed.code);
  }

  if (!rawText.trim()) return { success: true };

  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error(`Nextcloud ${request.action} returned non-JSON data`);
  }

  if (isRecord(json) && isRecord(json.ocs)) {
    const meta = isRecord(json.ocs.meta) ? json.ocs.meta : null;
    const statusText = text(meta?.status);
    const statusCode = typeof meta?.statuscode === "number" ? meta.statuscode : undefined;
    // OCS v1 often returns HTTP 200 even on failure; `statuscode` 100 or 200 means success.
    if (
      statusText === "failure" ||
      (statusCode !== undefined && statusCode !== 100 && statusCode !== 200)
    ) {
      throw nextcloudErrorOf(
        request.action,
        statusCode ?? response.status,
        text(meta?.message),
        statusCode,
      );
    }
    return json.ocs.data;
  }

  return json;
}

// ---------------------------------------------------------------------------------------------
// User ID resolution for WebDAV paths

const userIdCache = new Map<string, string>();

export const clearUserCache = () => userIdCache.clear();

function userCacheKey(access: NextcloudAccess): string {
  const hash = createHash("sha256").update(access.authHeader).digest("hex");
  return `${access.baseUrl}\n${hash}`;
}

/** Resolves the canonical Nextcloud user ID for `/remote.php/dav/files/{user}` paths. */
export async function resolveUserId(
  access: NextcloudAccess,
  options: CallOptions,
): Promise<string> {
  // Basic auth with a standard username maps directly without an extra roundtrip.
  if (access.mode === "basic" && !access.username.includes("@")) {
    return access.username;
  }

  const key = userCacheKey(access);
  const cached = userIdCache.get(key);
  if (cached) return cached;

  const data = await callOcs(
    access,
    { method: "GET", path: "/ocs/v1.php/cloud/user", action: "read the current user" },
    options,
  );
  const id = isRecord(data) ? text(data.id) : undefined;
  if (!id) throw new Error("Nextcloud did not return a user ID");
  userIdCache.set(key, id);
  return id;
}

// ---------------------------------------------------------------------------------------------
// WebDAV paths, requests, and XML parsing

/** Normalizes a Nextcloud file/folder path into clean segments without leading/trailing slashes. */
export function normalizeDavPath(raw: string | undefined): string {
  const input = (raw ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (!input) return "";
  const parts: string[] = [];
  for (const part of input.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") throw new Error('Path cannot contain ".." segments');
    parts.push(part);
  }
  return parts.join("/");
}

/** Encodes a normalized relative path for WebDAV URLs. */
export function encodeDavPath(normalizedPath: string): string {
  if (!normalizedPath) return "";
  return normalizedPath.split("/").map(encodeURIComponent).join("/");
}

/** Builds a WebDAV URL under `/remote.php/dav/files/{user}/...`. */
export function davFileUrl(baseUrl: string, userId: string, normalizedPath: string): string {
  const encoded = encodeDavPath(normalizedPath);
  const base = `${baseUrl}/remote.php/dav/files/${seg(userId)}`;
  return encoded ? `${base}/${encoded}` : `${base}/`;
}

export type DavRequest = {
  method:
    | "PROPFIND"
    | "PROPPATCH"
    | "GET"
    | "PUT"
    | "MKCOL"
    | "COPY"
    | "MOVE"
    | "DELETE"
    | "SEARCH";
  url: string;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
  action: string;
};

/** Sends a WebDAV request and returns the raw `Response`. */
export async function sendDav(
  access: NextcloudAccess,
  request: DavRequest,
  options: CallOptions,
): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: access.authHeader,
    ...request.headers,
  };
  const body =
    request.body === undefined
      ? undefined
      : typeof request.body === "string"
        ? request.body
        : Buffer.from(request.body);

  const response = await fetch(request.url, {
    method: request.method,
    headers,
    body,
    signal: requestSignal(options),
  });

  if (!response.ok) {
    const raw = await response.text().catch(() => "");
    const parsed = parseErrorBody(raw);
    throw nextcloudErrorOf(request.action, response.status, parsed.detail, parsed.code);
  }
  return response;
}

const asList = <T>(value: T | T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

export type DavItem = {
  id: string;
  name: string;
  path: string;
  type: "file" | "folder";
  size: number;
  contentType: string;
  lastModified: string;
  etag: string;
  permissions: string;
  favorite: boolean;
  /** Present on trashbin items. */
  trashbinFilename?: string;
  trashbinOriginalLocation?: string;
  trashbinDeletionTime?: string;
};

function mergeOkProps(rawPropstat: unknown): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  for (const stat of asList(rawPropstat as Record<string, unknown> | Record<string, unknown>[])) {
    if (!isRecord(stat)) continue;
    const status = typeof stat.status === "string" ? stat.status : "";
    if (status && !status.includes(" 200 ")) continue;
    if (isRecord(stat.prop)) Object.assign(merged, stat.prop);
  }
  return merged;
}

function relativePathFromHref(href: string, prefixMarker: string): string {
  let pathname = href;
  if (href.startsWith("http://") || href.startsWith("https://")) {
    try {
      pathname = new URL(href).pathname;
    } catch {
      pathname = href;
    }
  }
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // Keep raw pathname when malformed percent-encoding appears.
  }
  const idx = decoded.indexOf(prefixMarker);
  const rest = idx >= 0 ? decoded.slice(idx + prefixMarker.length) : decoded;
  return rest.replace(/^\/+|\/+$/g, "");
}

/** Parses a WebDAV `207 Multi-Status` XML body into structured Nextcloud file/folder items. */
export function parseMultistatus(
  xmlBody: string,
  prefixMarker: string,
  skipPath?: string,
): DavItem[] {
  const parsed = xmlParser.parse(xmlBody) as {
    multistatus?: { response?: Record<string, unknown> | Record<string, unknown>[] };
  };
  const responses = asList(parsed.multistatus?.response);
  const items: DavItem[] = [];
  const normalizedSkip = skipPath !== undefined ? normalizeDavPath(skipPath) : undefined;

  for (const entry of responses) {
    if (!isRecord(entry)) continue;
    const href = typeof entry.href === "string" ? entry.href : "";
    const relPath = relativePathFromHref(href, prefixMarker);
    if (normalizedSkip !== undefined && relPath === normalizedSkip) continue;

    const props = mergeOkProps(entry.propstat);
    const resourceType = isRecord(props.resourcetype) ? props.resourcetype : undefined;
    const isFolder = resourceType !== undefined && "collection" in resourceType;

    const rawSize = props.size ?? props.getcontentlength ?? "0";
    const size = Number(rawSize);
    const name = relPath.split("/").filter(Boolean).pop() ?? "/";
    const id = text(props.fileid) ?? text(props.id) ?? "";
    const etag = (typeof props.getetag === "string" ? props.getetag : "").replace(/^"|"$/g, "");
    const fav = props.favorite;
    const favorite = fav === "1" || fav === "true" || fav === true;

    const item: DavItem = {
      id,
      name,
      path: relPath ? `/${relPath}` : "/",
      type: isFolder ? "folder" : "file",
      size: Number.isFinite(size) ? size : 0,
      contentType: isFolder
        ? "httpd/unix-directory"
        : (text(props.getcontenttype) ?? "application/octet-stream"),
      lastModified: text(props.getlastmodified) ?? "",
      etag,
      permissions: text(props.permissions) ?? "",
      favorite,
    };

    const trashName = text(props["trashbin-filename"]);
    if (trashName) item.trashbinFilename = trashName;
    const trashOrig = text(props["trashbin-original-location"]);
    if (trashOrig) item.trashbinOriginalLocation = trashOrig;
    const trashDeleted = text(props["trashbin-deletion-time"]);
    if (trashDeleted) item.trashbinDeletionTime = trashDeleted;

    items.push(item);
  }
  return items;
}

/** Escapes XML text nodes and attributes safely. */
export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
