// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const WHATSAPP_CREDENTIAL = "whatsapp.api";
export const WHATSAPP_TRIGGER_CREDENTIAL = "whatsapp.trigger";

export const GRAPH_URL = "https://graph.facebook.com";
export const DEFAULT_VERSION = "v23.0";
/** The version for the app calls: the app token and the webhook subscriptions. */
export const APP_VERSION = "v19.0";

export type WhatsAppAccess = { accessToken: string; businessAccountId: string };

/** The access token and the business account ID of a credential. */
export function whatsappAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): WhatsAppAccess {
  if (!credential || credential.type !== WHATSAPP_CREDENTIAL) {
    throw new Error("The node needs a WhatsApp credential");
  }
  const { accessToken, businessAccountId } = credential.data;
  if (typeof accessToken !== "string" || accessToken === "") {
    throw new Error('The credential has no "accessToken"');
  }
  return {
    accessToken,
    businessAccountId: typeof businessAccountId === "string" ? businessAccountId : "",
  };
}

export type WhatsAppAppAccess = { appId: string; appSecret: string };

/** The app ID and the app secret of a trigger credential. */
export function whatsappAppAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): WhatsAppAppAccess {
  if (!credential || credential.type !== WHATSAPP_TRIGGER_CREDENTIAL) {
    throw new Error("The trigger needs a WhatsApp trigger credential");
  }
  const { appId, appSecret } = credential.data;
  if (typeof appId !== "string" || appId === "") {
    throw new Error('The credential has no "appId"');
  }
  if (typeof appSecret !== "string" || appSecret === "") {
    throw new Error('The credential has no "appSecret"');
  }
  return { appId, appSecret };
}

/** The ID part of a path. It cannot add a path segment. */
export const segment = (value: string): string => {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "." || trimmed === "..") {
    throw new Error("An ID of the WhatsApp API is empty or not valid");
  }
  return encodeURIComponent(trimmed);
};

export type WhatsAppRequest = {
  method: "GET" | "POST" | "DELETE";
  /** The path after the version, for example `/1234/messages`. */
  path: string;
  query?: Record<string, string>;
  /** A JSON body. */
  body?: Record<string, unknown>;
};

type GraphProblem = {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  error_user_msg?: string;
  fbtrace_id?: string;
};

type GraphAnswer = Record<string, unknown> & { error?: GraphProblem };

/** An error that the API gave. */
export class WhatsAppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "WhatsAppError";
    this.status = status;
    this.code = code;
  }
}

const SEND_FAILED =
  "Sending failed. If you send to a new test number, send a message to it from the Meta developer portal first";

/**
 * The error for a failed call. The messages of the two most common input errors name the
 * message type. The text never has the token.
 */
export function whatsappErrorOf(
  label: string,
  status: number,
  answer: GraphAnswer | null,
  messageType = "media",
): WhatsAppError {
  const problem = answer?.error;
  const code = String(problem?.code ?? "no_answer");
  if (status === 500)
    return new WhatsAppError(`${label} failed (500). ${SEND_FAILED}`, status, code);
  // The API puts the error code in front of the text, for example "(#131009) ".
  const text = (problem?.message ?? "").replace(/^\(#\d+\) /, "");
  if (
    status === 400 &&
    text.endsWith("is not a valid whatsapp business account media attachment ID")
  ) {
    return new WhatsAppError(`Invalid ${messageType} ID. ${text}`, status, code);
  }
  if (status === 400 && text.endsWith("is not a valid URI.")) {
    return new WhatsAppError(`Invalid ${messageType} URL. ${text}`, status, code);
  }
  const parts = [`${label} failed (${status})`];
  if (text) parts.push(text);
  if (problem?.error_user_msg) parts.push(problem.error_user_msg);
  return new WhatsAppError(parts.join(". "), status, code);
}

const signalOf = (signal: AbortSignal, timeoutMs: number) =>
  AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);

async function parse(response: Response): Promise<GraphAnswer | null> {
  return (await response.json().catch(() => null)) as GraphAnswer | null;
}

export type CallOptions = {
  signal: AbortSignal;
  timeoutMs: number;
  version: string;
  /** The message type, for the text of an input error. */
  messageType?: string;
};

/** One call to the Cloud API. The token goes in a header, never in the URL. */
export async function callWhatsApp(
  access: WhatsAppAccess,
  request: WhatsAppRequest,
  options: CallOptions,
  form?: FormData,
): Promise<Record<string, unknown>> {
  const url = new URL(`${GRAPH_URL}/${options.version}${request.path}`);
  for (const [key, value] of Object.entries(request.query ?? {})) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method: request.method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${access.accessToken}`,
      // fetch sets the content type with the boundary for a form.
      ...(request.body !== undefined && form === undefined
        ? { "content-type": "application/json" }
        : {}),
    },
    body: form ?? (request.body !== undefined ? JSON.stringify(request.body) : undefined),
    redirect: "error",
    signal: signalOf(options.signal, options.timeoutMs),
  });
  const answer = await parse(response);
  if (!response.ok || answer?.error) {
    throw whatsappErrorOf(
      `WhatsApp ${request.method} ${request.path}`,
      response.status,
      answer,
      options.messageType,
    );
  }
  return answer ?? {};
}

/** The form of a file upload: the file and the messaging product. */
export function uploadForm(file: { data: string; mimeType: string }, fileName: string): FormData {
  const form = new FormData();
  form.set("file", new Blob([Buffer.from(file.data, "base64")], { type: file.mimeType }), fileName);
  form.set("messaging_product", "whatsapp");
  form.set("type", file.mimeType);
  return form;
}

/** The token of the app, for the webhook subscriptions of the trigger. */
export async function appAccessToken(
  app: WhatsAppAppAccess,
  options: { signal: AbortSignal; timeoutMs: number },
): Promise<string> {
  const response = await fetch(`${GRAPH_URL}/${APP_VERSION}/oauth/access_token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: app.appId,
      client_secret: app.appSecret,
      grant_type: "client_credentials",
    }),
    redirect: "error",
    signal: signalOf(options.signal, options.timeoutMs),
  });
  const answer = await parse(response);
  if (!response.ok || answer?.error || typeof answer?.access_token !== "string") {
    throw whatsappErrorOf("WhatsApp app token", response.status, answer);
  }
  return answer.access_token;
}

export type AppSubscription = {
  object: string;
  callback_url: string;
  active: boolean;
  fields: { name: string; version?: string }[];
};

/** One call on the webhook subscriptions of the app. */
export async function callSubscriptions(
  app: WhatsAppAppAccess,
  call: { method: "GET" | "POST" | "DELETE"; form?: Record<string, string> },
  options: { signal: AbortSignal; timeoutMs: number },
): Promise<Record<string, unknown>> {
  const token = await appAccessToken(app, options);
  const response = await fetch(`${GRAPH_URL}/${APP_VERSION}/${segment(app.appId)}/subscriptions`, {
    method: call.method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token}`,
      ...(call.form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: call.form ? new URLSearchParams(call.form) : undefined,
    redirect: "error",
    signal: signalOf(options.signal, options.timeoutMs),
  });
  const answer = await parse(response);
  if (!response.ok || answer?.error) {
    throw whatsappErrorOf(`WhatsApp ${call.method} subscriptions`, response.status, answer);
  }
  return answer ?? {};
}
