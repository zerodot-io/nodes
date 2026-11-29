// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const APIFY_API_CREDENTIAL = "apify.apiKey";
export const APIFY_OAUTH2_CREDENTIAL = "apify.oauth2";

export const APIFY_API_URL = "https://api.apify.com";
export const APIFY_CONSOLE_URL = "https://console.apify.com";
/** The standby endpoint of the Web Fetch Actor. */
export const WEB_FETCH_URL = "https://web-fetch.apify.actor";
/** Each Server Actor has a `standbyUrl` on this domain. The token goes only to these hosts. */
export const ACTOR_HOST_SUFFIX = ".apify.actor";

/** The states in which a run is over. */
export const TERMINAL_RUN_STATUSES = ["SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"];

/** Time limits of one request, in milliseconds. */
export const REQUEST_TIMEOUT_MS = 60_000;
/** A dataset can be big and slow to send. */
export const DATASET_TIMEOUT_MS = 10 * 60_000;
export const WEB_FETCH_TIMEOUT_MS = 10 * 60_000;
/** Apify answers a Server Actor request with 504 after 300 seconds. Wait a little more. */
export const SERVER_ACTOR_TIMEOUT_MS = 310_000;

export const POLL_INTERVAL_MS = 1_000;
/** Extra time after the timeout of the run, while the node waits for the run to end. */
export const POLL_BUFFER_MS = 5 * 60_000;
/** The longest wait for a run that has no timeout of its own. */
export const POLL_MAX_MS = 24 * 60 * 60_000;

/** The most tries of one call. Wait 1, 2, 4, and 8 seconds between tries. */
const TRIES = 5;

export type ApifyAccess = { token: string };
export type CallOptions = {
  signal: AbortSignal;
  /** Replaces the wait between tries and polls. For tests. */
  sleep?: (ms: number) => Promise<void>;
};

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The token of a credential: an API token or the access token of an OAuth2 sign-in. */
export function apifyAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): ApifyAccess {
  if (credential?.type === APIFY_API_CREDENTIAL) {
    const token = text(credential.data.apiKey);
    if (!token) throw new Error('The credential has no "apiKey"');
    return { token };
  }
  if (credential?.type === APIFY_OAUTH2_CREDENTIAL) {
    const token = text(credential.data.accessToken);
    if (!token) throw new Error("The Apify credential is not connected to an account yet");
    return { token };
  }
  throw new Error("The node needs an Apify credential");
}

/** An error that Apify gave, or an error of the node. */
export class ApifyError extends Error {
  readonly status: number | undefined;
  /** The `type` of the error that Apify gave, such as `unknown-build-tag`. */
  readonly type: string | undefined;
  readonly data: unknown;

  constructor(message: string, status?: number, type?: string, data?: unknown) {
    super(message);
    this.name = "ApifyError";
    this.status = status;
    this.type = type;
    this.data = data;
  }
}

/** Short help for the statuses that people see most. */
const HINTS: Record<number, string> = {
  401: "Apify did not accept the token",
  402: "The account has no credit or no plan for this call",
  403: "The token cannot use this resource",
  404: "Apify did not find the resource. Check the IDs",
  429: "Apify limits the requests. Try again later",
};

type ErrorBody = {
  error?: string | { type?: string; message?: string; data?: { approvalUrl?: string } };
  code?: string;
  message?: string;
};

/**
 * The message and the type in an error body. Apify gives `{ error: { type, message } }`. Web Fetch
 * gives `{ error, code }`. Some answers have `{ message }` or plain text.
 */
export function errorFromBody(answer: unknown): { message?: string; type?: string } {
  if (typeof answer === "string") return { message: text(answer)?.slice(0, 1000) ?? undefined };
  if (!isObject(answer)) return {};
  const body = answer as ErrorBody;
  const detail = isObject(body.error) ? body.error : {};
  const message =
    text(detail.message) ?? text(body.error) ?? text(body.message) ?? text(answer.detail);
  const type = text(detail.type) ?? text(body.code);
  return { message: message?.slice(0, 1000), type: type ?? undefined };
}

/** The error for an answer with an error status. The text never has the token. */
export function apifyErrorOf(label: string, status: number, answer: unknown): ApifyError {
  const { message, type } = errorFromBody(answer);
  const parts = [`Apify ${label} failed (${status})`];
  if (message) parts.push(message);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new ApifyError(parts.join(". "), status, type, answer);
}

/** An ID or a key in a path is one segment. `.` and `..` are never valid. */
export function segment(value: string, name: string): string {
  const clean = value.trim();
  if (clean === "" || clean === "." || clean === "..") {
    throw new Error(`Apify: "${name}" is not valid`);
  }
  return encodeURIComponent(clean);
}

export type Call = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The path with the leading slash, for example `/v2/acts/abc/runs`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** The origin of the address. Default: the Apify API. */
  origin?: string;
  /** Time limit of this call. Default: 60 seconds. */
  timeoutMs?: number;
  /** Make the call one time only. For a call that can cost money. */
  noRetry?: boolean;
  /** Try again only after a 429. Apify did not start work for a 429. For a call that starts a run. */
  retryRateLimitOnly?: boolean;
};

/** The token goes only to the API of Apify and to the hosts of Actors. */
export function checkOrigin(origin: string): URL {
  const url = new URL(origin);
  const allowed =
    url.origin === APIFY_API_URL ||
    (url.protocol === "https:" && url.hostname.endsWith(ACTOR_HOST_SUFFIX));
  if (!allowed) throw new Error("Apify: the token can go only to api.apify.com or an Actor host");
  return url;
}

/** The full address of a call. A value that is undefined or empty is not sent. */
export function urlOf(call: Call): URL {
  const base = checkOrigin(call.origin ?? APIFY_API_URL);
  // A path with a backslash or a leading // can point to another host.
  if (call.path.includes("\\") || call.path.startsWith("//") || !call.path.startsWith("/")) {
    throw new Error("Apify: the path is not valid");
  }
  const url = new URL(call.path, base.origin);
  // Check the final address too. The path can have dot segments such as /a/..//host.
  if (url.origin !== base.origin || url.pathname.startsWith("//")) {
    throw new Error("Apify: the path is not valid");
  }
  checkOrigin(url.origin);
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url;
}

/** Waits. It stops with an error when the signal aborts. */
const defaultSleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });

export type RawAnswer = { status: number; contentType: string; bytes: Uint8Array };

/** The label of a call for an error message. It has no ID and no query. */
const labelOf = (call: Call) =>
  `${call.method} ${call.path.split("/").slice(0, 3).join("/").replace(/^\/+/, "")}`;

/**
 * One call with tries. It tries again after a 429 or a 5xx, and, for a GET, after a network
 * error. It gives back the answer of each other status, so the caller can read it.
 */
export async function sendApify(
  access: ApifyAccess,
  call: Call,
  options: CallOptions,
): Promise<RawAnswer> {
  const url = urlOf(call);
  const sleep = options.sleep ?? ((ms: number) => defaultSleep(ms, options.signal));
  const tries = call.noRetry ? 1 : TRIES;
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= tries - 1;
    try {
      const response = await fetch(url, {
        method: call.method,
        headers: {
          authorization: `Bearer ${access.token}`,
          accept: "*/*",
          "x-apify-integration-platform": "zerodot",
          ...(call.body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: call.body === undefined ? undefined : JSON.stringify(call.body),
        redirect: "error",
        signal: AbortSignal.any([
          options.signal,
          AbortSignal.timeout(call.timeoutMs ?? REQUEST_TIMEOUT_MS),
        ]),
      });
      const bytes = new Uint8Array(await response.arrayBuffer());
      const answer: RawAnswer = {
        status: response.status,
        contentType: (response.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "",
        bytes,
      };
      const again = response.status === 429 || (response.status >= 500 && !call.retryRateLimitOnly);
      if (!again || last) return answer;
    } catch (error) {
      // A stop of the run or a time limit is not tried again.
      if (options.signal.aborted || call.method !== "GET" || last) throw error;
    }
    await sleep(1000 * 2 ** attempt);
  }
}

/** The body of an answer, as JSON when it is JSON. */
export function decodeBody(answer: RawAnswer): unknown {
  if (answer.bytes.length === 0) return null;
  const content = new TextDecoder().decode(answer.bytes);
  try {
    return JSON.parse(content);
  } catch {
    return content;
  }
}

/** An Actor that needs a permission approval gives a link. The message names the link. */
function approvalOf(error: ApifyError): ApifyError {
  if (error.type !== "full-permission-actor-not-approved") return error;
  const body = isObject(error.data) ? (error.data as ErrorBody) : {};
  const detail = isObject(body.error) ? body.error : {};
  const link = text(detail.data?.approvalUrl);
  if (!link || !/^https?:\/\//.test(link)) return error;
  return new ApifyError(
    `${error.message}. Approve the permissions of the Actor at ${link}, then run it again`,
    error.status,
    error.type,
    error.data,
  );
}

/** One call that gives JSON. */
export async function callApify(
  access: ApifyAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  const answer = await sendApify(access, call, options);
  const body = decodeBody(answer);
  if (answer.status >= 400) throw approvalOf(apifyErrorOf(labelOf(call), answer.status, body));
  return body;
}

/** The `data` of an Apify answer, such as the run of a run call. */
export function dataOf(answer: unknown): Record<string, unknown> {
  const data = isObject(answer) ? answer.data : undefined;
  return isObject(data) ? data : {};
}

/** Reads the run until it ends. The wait ends at the timeout of the run plus 5 minutes. */
export async function pollRun(
  access: ApifyAccess,
  runId: string,
  options: CallOptions & { intervalMs?: number; now?: () => number },
): Promise<Record<string, unknown>> {
  const sleep = options.sleep ?? ((ms: number) => defaultSleep(ms, options.signal));
  const now = options.now ?? Date.now;
  const startedAt = now();
  let limit = POLL_MAX_MS;
  let checked = false;
  for (;;) {
    const run = dataOf(
      await callApify(
        access,
        { method: "GET", path: `/v2/actor-runs/${segment(runId, "runId")}` },
        options,
      ),
    );
    if (TERMINAL_RUN_STATUSES.includes(String(run.status))) return run;
    if (!checked) {
      const runOptions = isObject(run.options) ? run.options : {};
      const seconds = Number(runOptions.timeoutSecs);
      if (Number.isFinite(seconds) && seconds > 0) limit = seconds * 1000 + POLL_BUFFER_MS;
      checked = true;
    }
    const elapsed = now() - startedAt;
    if (elapsed > limit) {
      throw new ApifyError(
        `Timed out after ${Math.round(elapsed / 1000)} seconds while it waited for run ${runId}. The last status was ${String(run.status ?? "unknown")}`,
      );
    }
    await sleep(options.intervalMs ?? POLL_INTERVAL_MS);
  }
}
