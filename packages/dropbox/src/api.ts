// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const DROPBOX_OAUTH2_CREDENTIAL = "dropbox.oauth2";
export const DROPBOX_API = "https://api.dropboxapi.com/2";
export const DROPBOX_CONTENT_API = "https://content.dropboxapi.com/2";
export const DROPBOX_SCOPE = ["files.metadata.read", "files.content.read", "files.content.write"];

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The access token of the OAuth2 credential. The server refreshes it. */
export function dropboxToken(credential: Pick<ResolvedCredential, "type" | "data"> | null): string {
  if (credential?.type !== DROPBOX_OAUTH2_CREDENTIAL) {
    throw new Error("The node needs a Dropbox credential");
  }
  const token = text(credential.data.accessToken);
  if (!token) throw new Error("The Dropbox credential is not connected to an account yet");
  return token;
}

/** JSON for the `Dropbox-API-Arg` header. Non-ASCII chars are escaped so the header stays HTTP-safe. */
export function argHeader(value: unknown): string {
  return JSON.stringify(value).replace(
    /[\u007f-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

const HINTS: Record<number, string> = {
  401: " Connect the credential again.",
  403: " Check that the app has the right permissions and that the account can do this.",
  404: " Check the path or ID, and check that the account can see it.",
  409: " Check the path, the name, or the requested change.",
  429: " Dropbox limits the number of requests. Try again later.",
};

function retryAfterSeconds(response: Response, answer: unknown): number | undefined {
  const header = response.headers.get("retry-after");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds;
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.max(0, (date - Date.now()) / 1000);
  }
  const body = isObject(answer) ? answer : {};
  const direct = body.retry_after;
  if (typeof direct === "number" && direct >= 0) return direct;
  const error = isObject(body.error) ? body.error : {};
  const nested = error.retry_after;
  return typeof nested === "number" && nested >= 0 ? nested : undefined;
}

/** A clear error from a Dropbox answer. The token never goes in the text. */
export function dropboxError(
  status: number,
  answer: unknown,
  action: string,
  response?: Response,
): Error {
  const body = isObject(answer) ? answer : {};
  const summary = text(body.error_summary);
  const error = body.error;
  const tag = isObject(error) && text(error[".tag"]) ? text(error[".tag"]) : text(error);
  const detail = summary ?? tag ?? "no message";
  const hint = HINTS[status] ?? "";
  const err = new Error(`Dropbox could not ${action} (${status}): ${detail}.${hint}`);
  if (status === 429) {
    const wait = response ? retryAfterSeconds(response, answer) : undefined;
    if (wait !== undefined) (err as Error & { retryAfter?: number }).retryAfter = wait;
  }
  return err;
}

async function parseJson(response: Response): Promise<unknown> {
  return await response.json().catch(() => null);
}

async function wait(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(signal.reason ?? new Error("aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

const MAX_RETRIES = 3;

async function send(
  token: string,
  url: string,
  init: RequestInit,
  action: string,
  options: CallOptions,
): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.headers as Record<string, string> | undefined),
      },
      redirect: "error",
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
    });
    if (response.status !== 429 || attempt >= MAX_RETRIES) return response;
    const answer = await parseJson(response.clone());
    const seconds = retryAfterSeconds(response, answer) ?? 1;
    const ms = Math.min(seconds * 1000, 60_000);
    await wait(ms, options.signal);
  }
}

/** A Dropbox RPC call: POST JSON, answer JSON. `body` can be null. */
export async function rpc(
  token: string,
  path: string,
  body: unknown,
  action: string,
  options: CallOptions,
): Promise<unknown> {
  const response = await send(
    token,
    `${DROPBOX_API}${path}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    action,
    options,
  );
  const answer = await parseJson(response);
  if (!response.ok) throw dropboxError(response.status, answer, action, response);
  return answer;
}

export type DownloadResult = { bytes: Uint8Array; result: unknown };

/** A content download: metadata in `Dropbox-API-Result`, bytes in the body. */
export async function contentDownload(
  token: string,
  path: string,
  arg: unknown,
  action: string,
  options: CallOptions,
): Promise<DownloadResult> {
  const response = await send(
    token,
    `${DROPBOX_CONTENT_API}${path}`,
    {
      method: "POST",
      headers: { "Dropbox-API-Arg": argHeader(arg) },
    },
    action,
    options,
  );
  if (!response.ok) {
    throw dropboxError(response.status, await parseJson(response), action, response);
  }
  const raw = response.headers.get("Dropbox-API-Result");
  let result: unknown = null;
  if (raw) {
    try {
      result = JSON.parse(raw);
    } catch {
      result = null;
    }
  }
  return { bytes: new Uint8Array(await response.arrayBuffer()), result };
}

/** A content upload: arg in `Dropbox-API-Arg`, bytes in the body, answer JSON. */
export async function contentUpload(
  token: string,
  path: string,
  arg: unknown,
  bytes: Uint8Array,
  action: string,
  options: CallOptions,
): Promise<unknown> {
  const response = await send(
    token,
    `${DROPBOX_CONTENT_API}${path}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/octet-stream",
        "Dropbox-API-Arg": argHeader(arg),
      },
      body: Buffer.from(bytes),
    },
    action,
    options,
  );
  const answer = await parseJson(response);
  if (!response.ok) throw dropboxError(response.status, answer, action, response);
  return answer;
}
