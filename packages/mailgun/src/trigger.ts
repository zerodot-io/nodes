// SPDX-License-Identifier: AGPL-3.0-only
import { createHmac, timingSafeEqual } from "node:crypto";
import { defineNode, type ResolvedCredential, type WebhookVerdict } from "@zerodot/node-sdk";
import { z } from "zod";
import { MAILGUN_CREDENTIAL, mailgunAccess } from "./api";
import { MAILGUN_ICON } from "./icon";

export const EVENT_TYPES = [
  "*",
  "accepted",
  "delivered",
  "opened",
  "clicked",
  "permanent_fail",
  "temporary_fail",
  "complained",
  "unsubscribed",
  "rejected",
] as const;
export type EventType = Exclude<(typeof EVENT_TYPES)[number], "*">;

export const triggerConfig = z.object({
  events: z
    .array(z.enum(EVENT_TYPES))
    .min(1)
    .default(["delivered"])
    .meta({
      title: "Trigger On",
      labels: {
        "*": "All Events",
        accepted: "Accepted",
        delivered: "Delivered",
        opened: "Opened",
        clicked: "Clicked",
        permanent_fail: "Failed (Permanent)",
        temporary_fail: "Failed (Temporary)",
        complained: "Complained",
        unsubscribed: "Unsubscribed",
        rejected: "Rejected",
      },
      hints: {
        "*": "All events that Mailgun sends to this address",
        accepted: "Mailgun accepted the message and put it in the queue",
        delivered: "The recipient server accepted the message",
        opened: "The recipient opened the message",
        clicked: "The recipient clicked a link in the message",
        permanent_fail: "Mailgun cannot deliver the message, such as a bad address or a bounce",
        temporary_fail: "Delivery failed for now. Mailgun tries again",
        complained: "The recipient marked the message as spam",
        unsubscribed: "The recipient unsubscribed",
        rejected: "Mailgun did not accept the message",
      },
    }),
  additionalFields: z
    .object({
      maxAgeSeconds: z.number().int().min(1).max(86_400).meta({
        title: "Replay Window (Seconds)",
        description:
          "Refuse a request when the signed time is older than this. Empty means no check of the age",
      }),
    })
    .partial()
    .default({}),
});

export type MailgunTriggerConfig = z.output<typeof triggerConfig>;

/** The signature of Mailgun: the HMAC-SHA256 of the timestamp and the token, as hex text. */
export function mailgunSignature(signingKey: string, timestamp: string, token: string): string {
  return createHmac("sha256", signingKey).update(`${timestamp}${token}`).digest("hex");
}

type Signature = { timestamp: string; token: string; signature: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : typeof value === "number" ? String(value) : undefined;

/** The signature fields of the body. */
export function signatureOf(body: unknown): Signature | undefined {
  if (!isObject(body) || !isObject(body.signature)) return undefined;
  const timestamp = text(body.signature.timestamp);
  const token = text(body.signature.token);
  const signature = text(body.signature.signature);
  return timestamp && token && signature ? { timestamp, token, signature } : undefined;
}

/**
 * Checks the signature of a request. `maxAgeSeconds` is the replay window. Without it, the
 * age of the timestamp is not checked. `now` is in milliseconds.
 */
export function verifyMailgunRequest(
  signingKey: string,
  body: unknown,
  maxAgeSeconds?: number,
  now: number = Date.now(),
): boolean {
  const given = signatureOf(body);
  if (!given) return false;
  const wanted = Buffer.from(mailgunSignature(signingKey, given.timestamp, given.token));
  const actual = Buffer.from(given.signature);
  if (actual.byteLength !== wanted.byteLength || !timingSafeEqual(actual, wanted)) return false;
  if (maxAgeSeconds !== undefined) {
    const seconds = Number(given.timestamp);
    if (!Number.isFinite(seconds) || Math.abs(now / 1000 - seconds) > maxAgeSeconds) return false;
  }
  return true;
}

/** The event type. Mailgun sends a failure as `failed` with a severity. */
export function eventOf(data: Record<string, unknown>): EventType | undefined {
  const name = text(data.event);
  switch (name) {
    case "accepted":
    case "delivered":
    case "opened":
    case "clicked":
    case "complained":
    case "unsubscribed":
    case "rejected":
      return name;
    case "failed":
      return text(data.severity) === "temporary" ? "temporary_fail" : "permanent_fail";
    default:
      return undefined;
  }
}

/** Decides about a request that has a valid signature. */
export function checkMailgunEvent(config: MailgunTriggerConfig, body: unknown): WebhookVerdict {
  const data = isObject(body) && isObject(body["event-data"]) ? body["event-data"] : undefined;
  if (!data) return { verdict: "ignore" };
  const type = eventOf(data);
  if (!type) return { verdict: "ignore" };
  if (!config.events.includes("*") && !(config.events as readonly string[]).includes(type)) {
    return { verdict: "ignore" };
  }
  const message = isObject(data.message) ? data.message : {};
  const headers = isObject(message.headers) ? message.headers : {};
  const status = isObject(data["delivery-status"]) ? data["delivery-status"] : {};
  return {
    verdict: "accept",
    input: {
      type,
      event: text(data.event) ?? null,
      severity: text(data.severity) ?? null,
      recipient: text(data.recipient) ?? null,
      timestamp: typeof data.timestamp === "number" ? data.timestamp : null,
      messageId: text(headers["message-id"]) ?? null,
      subject: text(headers.subject) ?? null,
      tags: Array.isArray(data.tags) ? data.tags : [],
      reason: text(data.reason) ?? null,
      url: text(data.url) ?? null,
      deliveryStatus: status,
      userVariables: isObject(data["user-variables"]) ? data["user-variables"] : {},
      // The full event as Mailgun sent it.
      eventData: data,
    },
  };
}

/** The JSON body. When the server did not parse it, this parses the raw text. */
function bodyOf(request: { body: unknown; rawBody?: string }): unknown {
  if (isObject(request.body) || request.rawBody === undefined) return request.body;
  try {
    return JSON.parse(request.rawBody);
  } catch {
    return undefined;
  }
}

const signingKeyOf = (credential: Pick<ResolvedCredential, "type" | "data"> | null): string => {
  const key = mailgunAccess(credential).webhookSigningKey;
  if (!key) throw new Error('The credential has no "webhookSigningKey"');
  return key;
};

export default defineNode({
  type: "trigger.mailgun",
  label: "Mailgun Trigger",
  description: "Start the workflow on a Mailgun event, such as delivered, opened, or failed",
  category: "trigger",
  app: "Mailgun",
  icon: "Mail01Icon",
  iconUrl: MAILGUN_ICON,
  config: triggerConfig,
  defaultConfig: { events: ["delivered"], additionalFields: {} },
  credentialTypes: [MAILGUN_CREDENTIAL],
  ports: { in: [], out: ["out"] },
  subtitle: (config) =>
    Array.isArray(config.events) ? `Events: ${config.events.join(", ")}` : undefined,
  // The input is { type, event, severity, recipient, timestamp, messageId, subject, tags,
  // reason, url, deliveryStatus, userVariables, eventData }.
  run: ({ input }) => ({ port: "out", data: input }),
  // Mailgun sends the events to a webhook address that you set in the Mailgun dashboard, under
  // Sending > Webhooks. Each request has a signature in the body.
  webhook: {
    async receive({ config: raw, credential, request }) {
      let key: string;
      try {
        key = signingKeyOf(credential);
      } catch {
        return { verdict: "forbidden", status: 401 };
      }
      const config = triggerConfig.parse(raw);
      const body = bodyOf(request);
      if (!verifyMailgunRequest(key, body, config.additionalFields.maxAgeSeconds)) {
        return { verdict: "forbidden", status: 401 };
      }
      return checkMailgunEvent(config, body);
    },
    /** Checks that the credential has the signing key. The signature needs it. */
    async activate({ credential }) {
      signingKeyOf(credential);
      return {};
    },
  },
  // No `webhookTest`: Mailgun sends events only to the address in the dashboard.
});
