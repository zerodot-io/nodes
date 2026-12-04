// SPDX-License-Identifier: AGPL-3.0-only
import { createHmac, timingSafeEqual } from "node:crypto";
import { defineNode, type WebhookVerdict } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  type AppSubscription,
  callSubscriptions,
  WHATSAPP_TRIGGER_CREDENTIAL,
  whatsappAppAccess,
} from "./api";
import { WHATSAPP_ICON } from "./icon";

const WEBHOOK_OBJECT = "whatsapp_business_account";
const TIMEOUT_MS = 15_000;

export const UPDATES = [
  "account_review_update",
  "account_update",
  "business_capability_update",
  "message_template_quality_update",
  "message_template_status_update",
  "messages",
  "phone_number_name_update",
  "phone_number_quality_update",
  "security",
  "template_category_update",
] as const;

export const STATUS_UPDATES = ["all", "deleted", "delivered", "failed", "read", "sent"] as const;

export const triggerConfig = z.object({
  updates: z
    .array(z.enum(UPDATES))
    .default([])
    .meta({
      title: "Trigger On",
      labels: {
        account_review_update: "Account Review Update",
        account_update: "Account Update",
        business_capability_update: "Business Capability Update",
        message_template_quality_update: "Message Template Quality Update",
        message_template_status_update: "Message Template Status Update",
        messages: "Messages",
        phone_number_name_update: "Phone Number Name Update",
        phone_number_quality_update: "Phone Number Quality Update",
        security: "Security",
        template_category_update: "Template Category Update",
      },
      description:
        "Meta allows one WhatsApp trigger for each Meta app. If another webhook already has the subscription of the app, activation fails",
    }),
  options: z
    .object({
      messageStatusUpdates: z
        .array(z.enum(STATUS_UPDATES))
        .default(["all"])
        .meta({
          title: "Receive Message Status Updates",
          labels: {
            all: "All",
            deleted: "Deleted",
            delivered: "Delivered",
            failed: "Failed",
            read: "Read",
            sent: "Sent",
          },
          description:
            "WhatsApp sends a notice when the status of a message changes, for example from Sent to Delivered and from Delivered to Read. Select the statuses that start the workflow, to avoid more than one run for one message",
        }),
    })
    .partial()
    .optional()
    .meta({ ui: "collection" }),
});

export type WhatsAppTriggerConfig = z.output<typeof triggerConfig>;

/** The `X-Hub-Signature-256` value of a webhook request from Meta. */
export function whatsappSignature(secret: string, rawBody: string): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;
}

/** Checks the signature of a request. The body must be the raw text that Meta sent. */
export function verifyWhatsappRequest(
  secret: string,
  request: { headers: Record<string, string>; rawBody?: string },
): boolean {
  const given = Buffer.from(request.headers["x-hub-signature-256"] ?? "");
  const wanted = Buffer.from(whatsappSignature(secret, request.rawBody ?? ""));
  return given.byteLength === wanted.byteLength && timingSafeEqual(given, wanted);
}

export type WhatsAppEvent = { field: string; statuses?: { status: string }[] } & Record<
  string,
  unknown
>;

/**
 * Filters the events by the status updates. No setting keeps all events. An empty list drops the
 * events that have statuses. A list without "all" keeps the events of the listed statuses, and
 * the events that have no statuses.
 */
export function filterStatuses(
  events: WhatsAppEvent[],
  allowed: readonly string[] | undefined,
): WhatsAppEvent[] {
  if (!allowed) return events;
  if (allowed.length === 0) return events.filter((event) => !event.statuses);
  if (!allowed.includes("all")) {
    return events.filter((event) => {
      const statuses = event.statuses;
      if (statuses?.length) return statuses.some((status) => allowed.includes(status.status));
      return true;
    });
  }
  return events;
}

type WebhookBody = {
  object?: string;
  entry?: { changes?: { field?: string; value?: Record<string, unknown> }[] }[];
};

/** Decides about a request that has a valid signature. */
export function checkWhatsappWebhook(config: WhatsAppTriggerConfig, body: unknown): WebhookVerdict {
  const payload = (body ?? {}) as WebhookBody;
  if (payload.object !== WEBHOOK_OBJECT) return { verdict: "ignore" };
  const events: WhatsAppEvent[] = (Array.isArray(payload.entry) ? payload.entry : [])
    .flatMap((entry) => (Array.isArray(entry.changes) ? entry.changes : []))
    .map((change) => ({ ...change.value, field: change.field ?? "" }));
  const accepted = filterStatuses(events, config.options?.messageStatusUpdates);
  if (accepted.length === 0) return { verdict: "ignore" };
  return { verdict: "accept", input: accepted };
}

const sameFields = (subscription: AppSubscription, wanted: string[]) =>
  subscription.fields
    .map((field) => field.name)
    .sort()
    .join(",") === [...wanted].sort().join(",");

export default defineNode({
  type: "trigger.whatsapp",
  label: "WhatsApp Trigger",
  description:
    "Start the workflow on a WhatsApp event, such as a new message, a message status, or a template update",
  category: "trigger",
  app: "WhatsApp",
  icon: "WhatsappIcon",
  iconUrl: WHATSAPP_ICON,
  config: triggerConfig,
  defaultConfig: { updates: [], options: {} },
  credentialTypes: [WHATSAPP_TRIGGER_CREDENTIAL],
  ports: { in: [], out: ["out"] },
  subtitle: (config) =>
    Array.isArray(config.updates) && config.updates.length > 0
      ? config.updates.join(", ")
      : undefined,
  webhook: {
    async receive({ config: raw, credential, request, node }) {
      if (request.method === "GET") {
        // Meta sends `hub.challenge` when it saves the Callback URL. The verify token is the ID
        // of this node, and the answer must be the challenge as plain text.
        const challenge = request.query["hub.challenge"];
        if (typeof challenge !== "string" || challenge === "") {
          return { verdict: "ignore", response: { status: 400, body: "" } };
        }
        if (request.query["hub.verify_token"] !== node.id) {
          return { verdict: "forbidden", status: 403 };
        }
        return { verdict: "ignore", response: { status: 200, body: challenge } };
      }
      const { appSecret } = whatsappAppAccess(credential);
      if (!verifyWhatsappRequest(appSecret, request)) {
        return { verdict: "forbidden", status: 401 };
      }
      return checkWhatsappWebhook(triggerConfig.parse(raw), request.body);
    },
    /** Subscribes the app to the events. Meta calls the webhook address with a challenge. */
    async activate({ config: raw, credential, url, node, signal }) {
      const app = whatsappAppAccess(credential);
      const { updates } = triggerConfig.parse(raw);
      if (updates.length === 0) throw new Error('The WhatsApp trigger needs one or more "updates"');
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const listed = await callSubscriptions(app, { method: "GET" }, options);
      const subscriptions = Array.isArray(listed.data) ? (listed.data as AppSubscription[]) : [];
      const existing = subscriptions.find((subscription) => subscription.object === WEBHOOK_OBJECT);
      if (existing && existing.callback_url !== url) {
        throw new Error(
          `The WhatsApp App ID ${app.appId} already has a webhook subscription. Delete it or use another app before you start the trigger. WhatsApp allows one trigger for each app`,
        );
      }
      if (existing?.active && sameFields(existing, updates)) return null;
      await callSubscriptions(
        app,
        {
          method: "POST",
          form: {
            object: WEBHOOK_OBJECT,
            callback_url: url,
            verify_token: node.id,
            fields: JSON.stringify(updates),
            include_values: "true",
          },
        },
        options,
      );
      return null;
    },
    /** Removes the subscription of the app. */
    async deactivate({ credential, url, signal }) {
      const app = whatsappAppAccess(credential);
      const options = { signal, timeoutMs: TIMEOUT_MS };
      const listed = await callSubscriptions(app, { method: "GET" }, options);
      const subscriptions = Array.isArray(listed.data) ? (listed.data as AppSubscription[]) : [];
      const ours = subscriptions.find(
        (subscription) =>
          subscription.object === WEBHOOK_OBJECT && subscription.callback_url === url,
      );
      // A subscription of another webhook is not ours to remove.
      if (ours) {
        await callSubscriptions(
          app,
          { method: "DELETE", form: { object: WEBHOOK_OBJECT } },
          options,
        );
      }
      return null;
    },
  },
  webhookTest: {
    hint: "The trigger subscribes the Meta app to the events. Send a WhatsApp message to the business number",
  },
  // The input is the list of events. Each event is the `value` of a change, with its `field`.
  run: ({ input }) => ({ port: "out", data: input }),
});
