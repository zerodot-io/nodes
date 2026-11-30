// SPDX-License-Identifier: AGPL-3.0-only
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  defineNode,
  type WebhookContext,
  type WebhookRequest,
  type WebhookVerdict,
} from "@zerodot/node-sdk";
import { z } from "zod";
import { callHubspot, developerAccess, HUBSPOT_DEVELOPER_CREDENTIAL, HubspotError } from "./api";
import { HUBSPOT_ICON } from "./icon";
import { hubspotTriggerLoaders } from "./load";

const TIMEOUT_MS = 15_000;

export const EVENT_TYPES = [
  "company.creation",
  "company.deletion",
  "company.propertyChange",
  "contact.creation",
  "contact.deletion",
  "contact.privacyDeletion",
  "contact.propertyChange",
  "conversation.creation",
  "conversation.deletion",
  "conversation.newMessage",
  "conversation.privacyDeletion",
  "conversation.propertyChange",
  "deal.creation",
  "deal.deletion",
  "deal.propertyChange",
  "ticket.creation",
  "ticket.deletion",
  "ticket.propertyChange",
] as const;

/** The events that need the name of a property. */
export const propertyEvents: readonly string[] = EVENT_TYPES.filter((name) =>
  name.endsWith(".propertyChange"),
);

/** HubSpot asks for a tolerance of 5 minutes for the v3 signature. */
export const TOLERANCE_SECONDS = 300;

const eventItem = z.object({
  name: z
    .enum(EVENT_TYPES)
    .default("contact.creation")
    .meta({
      title: "Name",
      labels: {
        "company.creation": "Company Created",
        "company.deletion": "Company Deleted",
        "company.propertyChange": "Company Property Changed",
        "contact.creation": "Contact Created",
        "contact.deletion": "Contact Deleted",
        "contact.privacyDeletion": "Contact Privacy Deleted",
        "contact.propertyChange": "Contact Property Changed",
        "conversation.creation": "Conversation Creation",
        "conversation.deletion": "Conversation Deletion",
        "conversation.newMessage": "Conversation New Message",
        "conversation.privacyDeletion": "Conversation Privacy Deletion",
        "conversation.propertyChange": "Conversation Property Change",
        "deal.creation": "Deal Created",
        "deal.deletion": "Deal Deleted",
        "deal.propertyChange": "Deal Property Changed",
        "ticket.creation": "Ticket Created",
        "ticket.deletion": "Ticket Deleted",
        "ticket.propertyChange": "Ticket Property Changed",
      },
      hints: {
        "company.creation": "A company is created in the account",
        "company.deletion": "A company is deleted in the account",
        "company.propertyChange": "A property that you name changes for a company",
        "contact.creation": "A contact is created in the account",
        "contact.deletion": "A contact is deleted in the account",
        "contact.privacyDeletion": "A contact is deleted for privacy compliance reasons",
        "contact.propertyChange": "A property that you name changes for a contact",
        "conversation.creation": "A new thread is created in the account",
        "conversation.deletion": "A thread is archived or soft-deleted in the account",
        "conversation.newMessage": "A new message on a thread is received",
        "conversation.privacyDeletion": "A thread is permanently deleted in the account",
        "conversation.propertyChange": "A property on a thread changes",
        "deal.creation": "A deal is created in the account",
        "deal.deletion": "A deal is deleted in the account",
        "deal.propertyChange": "A property that you name changes for a deal",
        "ticket.creation": "A ticket is created in the account",
        "ticket.deletion": "A ticket is deleted in the account",
        "ticket.propertyChange": "A property that you name changes for a ticket",
      },
    }),
  property: z
    .string()
    .optional()
    .meta({
      loadOptions: "eventProperties",
      dependsOn: [".name"],
      title: "Property Name",
      description:
        "The internal name of the property. Needed for the events that end with Property Changed. For a conversation use assignedTo, isArchived, or status",
    }),
});

export const triggerConfig = z.object({
  events: z
    .array(eventItem)
    .min(1)
    .default([{ name: "contact.creation" }])
    .meta({ title: "Events" }),
  additionalFields: z
    .object({
      maxConcurrentRequests: z.number().int().min(5).meta({
        title: "Max Concurrent Requests",
        description: "The most requests that HubSpot sends at the same time. At least 5",
      }),
    })
    .partial()
    .default({})
    .meta({ ui: "collection" }),
});

export type HubspotTriggerConfig = z.output<typeof triggerConfig>;

/** The value of a header. The name can be in any case. */
export function headerOf(headers: Record<string, string>, name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

/** The v1 signature: the SHA-256 hash of the client secret and the raw body, as hex. */
export function signatureV1(secret: string, rawBody: string): string {
  return createHash("sha256").update(`${secret}${rawBody}`).digest("hex");
}

/** The v3 signature: the base64 HMAC-SHA256 of method, address, body, and timestamp. */
export function signatureV3(
  secret: string,
  method: string,
  uri: string,
  rawBody: string,
  timestamp: string,
): string {
  return createHmac("sha256", secret)
    .update(`${method}${uri}${rawBody}${timestamp}`)
    .digest("base64");
}

function same(given: string, wanted: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(wanted);
  return a.byteLength === b.byteLength && timingSafeEqual(a, b);
}

/**
 * Checks the signature of a request. A valid v1 signature (header `X-HubSpot-Signature`) or a
 * valid v3 signature (header `X-HubSpot-Signature-v3`, inside the tolerance) is enough.
 * `now` is in milliseconds.
 */
export function verifyHubspotRequest(
  secret: string,
  request: Pick<WebhookRequest, "method" | "headers" | "rawBody">,
  url: string,
  now: number = Date.now(),
): boolean {
  // Without the raw body, the signature cannot be checked.
  if (request.rawBody === undefined) return false;
  const v3 = headerOf(request.headers, "x-hubspot-signature-v3");
  // A request with a v3 signature must pass the v3 check. There is no fallback to v1.
  if (v3 !== undefined) {
    const timestamp = headerOf(request.headers, "x-hubspot-request-timestamp");
    if (!timestamp || !/^\d+$/.test(timestamp)) return false;
    if (Math.abs(now - Number(timestamp)) > TOLERANCE_SECONDS * 1000) return false;
    const wanted = signatureV3(
      secret,
      request.method.toUpperCase(),
      url,
      request.rawBody,
      timestamp,
    );
    return same(v3, wanted);
  }
  const v1 = headerOf(request.headers, "x-hubspot-signature");
  return v1 !== undefined && same(v1, signatureV1(secret, request.rawBody));
}

const ID_KEYS = [
  ["contact", "contactId"],
  ["company", "companyId"],
  ["deal", "dealId"],
  ["ticket", "ticketId"],
  ["conversation", "conversationId"],
] as const;

/** Each event gets the ID under a name for its object, such as `contactId`. */
export function shapeEvents(body: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(body)) return null;
  return body
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    .map((item) => {
      const event: Record<string, unknown> = { ...item };
      const type = typeof event.subscriptionType === "string" ? event.subscriptionType : "";
      for (const [word, name] of ID_KEYS) {
        if (type.includes(word)) event[name] = item.objectId;
      }
      if (ID_KEYS.some(([word]) => type.includes(word))) delete event.objectId;
      return event;
    });
}

/** Decides about a request that has a valid signature. */
export function checkHubspotEvent(rawBody: string): WebhookVerdict {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { verdict: "ignore" };
  }
  const events = shapeEvents(parsed);
  if (!events || events.length === 0) return { verdict: "ignore" };
  return { verdict: "accept", input: events };
}

type Access = ReturnType<typeof developerAccess>;
type Options = { signal: AbortSignal; timeoutMs: number };

const base = (access: Access) => `/webhooks/v3/${encodeURIComponent(access.appId)}`;
const withKey = (access: Access) => ({ kind: "hapikey", key: access.apiKey }) as const;

/** Removes each subscription and the settings of the app. A 404 is fine. */
async function clearApp(access: Access, options: Options): Promise<void> {
  const list = await callHubspot(
    withKey(access),
    { method: "GET", path: `${base(access)}/subscriptions` },
    options,
  ).catch((error: unknown) => {
    if (error instanceof HubspotError && error.status === 404) return null;
    throw error;
  });
  const results = (list as { results?: { id?: number | string }[] } | null)?.results ?? [];
  for (const subscription of results) {
    if (subscription.id === undefined) continue;
    await callHubspot(
      withKey(access),
      {
        method: "DELETE",
        path: `${base(access)}/subscriptions/${encodeURIComponent(String(subscription.id))}`,
      },
      options,
    );
  }
  try {
    await callHubspot(
      withKey(access),
      { method: "DELETE", path: `${base(access)}/settings` },
      options,
    );
  } catch (error) {
    if (!(error instanceof HubspotError && error.status === 404)) throw error;
  }
}

export default defineNode({
  type: "trigger.hubspot",
  label: "HubSpot Trigger",
  description: "Start the workflow when an event happens in HubSpot, such as a new contact",
  category: "trigger",
  app: "HubSpot",
  icon: "UserGroupIcon",
  iconUrl: HUBSPOT_ICON,
  config: triggerConfig,
  loadOptions: hubspotTriggerLoaders,
  defaultConfig: { events: [{ name: "contact.creation" }], additionalFields: {} },
  // The credential sets the webhook of the app at HubSpot, and checks the signature.
  credentialTypes: [HUBSPOT_DEVELOPER_CREDENTIAL],
  ports: { in: [], out: ["out"] },
  subtitle: (config) =>
    Array.isArray(config.events) && config.events.length > 0
      ? config.events
          .map((event) => (typeof event === "object" && event ? String(event.name) : ""))
          .filter(Boolean)
          .join(", ")
      : undefined,
  // The input is a list of events. Each event has `subscriptionType`, `occurredAt`, and
  // an ID such as `contactId`.
  run: ({ input }) => ({ port: "out", data: input }),
  webhook: {
    async receive({ credential, request, url }) {
      // HubSpot does not send a GET to the address. A GET gets a plain answer.
      if (request.method.toUpperCase() !== "POST") {
        return { verdict: "ignore", response: { status: 200, body: { ok: true } } };
      }
      let secret: string;
      try {
        secret = developerAccess(credential).clientSecret;
      } catch {
        return { verdict: "forbidden", status: 401 };
      }
      if (!verifyHubspotRequest(secret, request, url)) {
        return { verdict: "forbidden", status: 401 };
      }
      return checkHubspotEvent(request.rawBody ?? "");
    },

    /**
     * Sets the webhook of the app. HubSpot allows one address for each app, so the trigger
     * removes the old settings and subscriptions first.
     */
    async activate({ config: raw, credential, url, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      const access = developerAccess(credential);
      const options = { signal, timeoutMs: TIMEOUT_MS };
      if (config.events.length === 0) throw new Error("You must define at least one event");
      for (const event of config.events) {
        if (propertyEvents.includes(event.name) && !event.property?.trim()) {
          throw new Error(`The event "${event.name}" needs a property name`);
        }
      }
      await clearApp(access, options);
      try {
        await callHubspot(
          withKey(access),
          {
            method: "PUT",
            path: `${base(access)}/settings`,
            body: {
              targetUrl: url,
              throttling: {
                maxConcurrentRequests: config.additionalFields.maxConcurrentRequests ?? 5,
              },
            },
          },
          options,
        );
        for (const event of config.events) {
          await callHubspot(
            withKey(access),
            {
              method: "POST",
              path: `${base(access)}/subscriptions`,
              body: {
                eventType: event.name,
                active: true,
                ...(propertyEvents.includes(event.name)
                  ? { propertyName: event.property?.trim() }
                  : {}),
              },
            },
            options,
          );
        }
      } catch (error) {
        // Do not leave a part of the setup. HubSpot allows one address for each app.
        await clearApp(access, options).catch(() => undefined);
        throw error;
      }
      return { appId: access.appId };
    },

    /** Removes the subscriptions and the settings. */
    async deactivate({ credential, signal }: WebhookContext) {
      const access = developerAccess(credential);
      await clearApp(access, { signal, timeoutMs: TIMEOUT_MS });
      return null;
    },
  },
  webhookTest: {
    hint: "One HubSpot app allows one trigger. A test run sets the webhook of the app to the test address. Create a contact in HubSpot to send an event",
  },
});
