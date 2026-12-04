// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const CLOUDINARY_CREDENTIAL = "cloudinary.api";

export type CloudinaryAccess = {
  cloudName: string;
  apiKey: string;
  authHeader: string;
};

export type CallOptions = { signal: AbortSignal; timeoutMs: number };

export type CloudinaryRequest = {
  method: "GET" | "POST";
  /** Path after `/v1_1/{cloudName}`, for example `/resources/image/upload`. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  /** Multipart form body for upload/destroy. */
  form?: FormData;
  action: string;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The connection settings from a Cloudinary credential. */
export function cloudinaryAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): CloudinaryAccess {
  if (!credential || credential.type !== CLOUDINARY_CREDENTIAL) {
    throw new Error("The node needs a Cloudinary credential");
  }
  const cloudName = text(credential.data.cloudName);
  const apiKey = text(credential.data.apiKey);
  const apiSecret =
    typeof credential.data.apiSecret === "string" && credential.data.apiSecret !== ""
      ? credential.data.apiSecret
      : undefined;

  if (!cloudName) throw new Error('The credential has no "cloudName"');
  if (!apiKey) throw new Error('The credential has no "apiKey"');
  if (!apiSecret) throw new Error('The credential has no "apiSecret"');

  const authHeader = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`, "utf8").toString("base64")}`;
  return { cloudName, apiKey, authHeader };
}

export class CloudinaryError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "CloudinaryError";
    this.status = status;
  }
}

const HINTS: Record<number, string> = {
  400: "Cloudinary rejected the request. Check the parameters",
  401: "Cloudinary did not accept the credentials. Check the API key and API secret",
  403: "Cloudinary denied this action. Check the credentials and permissions",
  404: "Cloudinary could not find the requested resource. Check the public ID, resource type, and delivery type",
  420: "Cloudinary rate limit reached. Try again later",
  429: "Cloudinary rate limit reached. Try again later",
};

function detailOf(answer: unknown, raw: string): string | undefined {
  if (isRecord(answer)) {
    const error = answer.error;
    if (isRecord(error)) {
      const message = text(error.message);
      if (message) return message;
    }
    const message = text(answer.message);
    if (message) return message;
  }
  const trimmed = raw.trim();
  if (trimmed && !trimmed.startsWith("{") && !trimmed.startsWith("<")) {
    return trimmed.slice(0, 200);
  }
  return undefined;
}

export function cloudinaryErrorOf(
  action: string,
  status: number,
  answer: unknown,
  raw = "",
): CloudinaryError {
  const parts = [`Cloudinary ${action} failed (${status})`];
  const detail = detailOf(answer, raw);
  if (detail) parts.push(detail);
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new CloudinaryError(parts.join(". "), status);
}

function requestSignal(options: CallOptions): AbortSignal {
  return AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
}

export function buildUrl(
  cloudName: string,
  path: string,
  query: CloudinaryRequest["query"] = {},
): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}${normalized}`,
  );
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readBody(response: Response): Promise<{ answer: unknown; raw: string }> {
  const raw = await response.text().catch(() => "");
  if (!raw.trim()) return { answer: null, raw };
  try {
    return { answer: JSON.parse(raw) as unknown, raw };
  } catch {
    return { answer: null, raw };
  }
}

const MAX_RETRIES = 3;
const MAX_RETRY_WAIT_MS = 60_000;

function retryAfterMs(header: string | null): number {
  const seconds = Number(header ?? Number.NaN);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds * 1000) : 1000;
}

async function wait(ms: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** One Cloudinary API call. Returns a JSON object, or `null` for empty answers. */
export async function callCloudinary(
  access: CloudinaryAccess,
  request: CloudinaryRequest,
  options: CallOptions,
): Promise<Record<string, unknown> | null> {
  const url = buildUrl(access.cloudName, request.path, request.query);

  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      method: request.method,
      headers: {
        accept: "application/json",
        authorization: access.authHeader,
        "user-agent": "zerodot",
      },
      ...(request.form ? { body: request.form } : {}),
      redirect: "error",
      signal: requestSignal(options),
    });

    const { answer, raw } = await readBody(response);
    if (response.ok) {
      if (isRecord(answer)) return answer;
      return answer === null ? null : { value: answer };
    }

    if (response.status === 420 || response.status === 429) {
      const waitMs = retryAfterMs(response.headers.get("retry-after"));
      if (attempt < MAX_RETRIES && waitMs <= MAX_RETRY_WAIT_MS) {
        await wait(waitMs, options.signal);
        continue;
      }
    }

    throw cloudinaryErrorOf(request.action, response.status, answer, raw);
  }
}

/** Encodes a Cloudinary public ID for path segments. */
export function encodePublicId(publicId: string): string {
  return encodeURIComponent(publicId);
}

/** Appends a string field to a FormData body when the value is present. */
export function appendIfPresent(form: FormData, key: string, value: unknown): void {
  if (value === undefined || value === null) return;
  if (typeof value === "boolean") {
    form.append(key, value ? "true" : "false");
    return;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return;
    form.append(key, String(value));
    return;
  }
  if (typeof value === "string") {
    if (value.trim() === "") return;
    form.append(key, value);
  }
}
