// SPDX-License-Identifier: AGPL-3.0-only
import { createHash, timingSafeEqual } from "node:crypto";
import { defineNode, type WebhookVerdict } from "@zerodot/node-sdk";
import { z } from "zod";
import { STRAPI_API_TOKEN, STRAPI_PASSWORD, strapiAccess } from "./api";
import { STRAPI_ICON } from "./icon";

/** The event names of the Strapi webhooks. */
export const EVENT_TYPES = [
  "*",
  "entry.create",
  "entry.update",
  "entry.delete",
  "entry.publish",
  "entry.unpublish",
  "media.create",
  "media.update",
  "media.delete",
  "review-workflows.updateEntryStage",
  "releases.publish",
] as const;

export const triggerConfig = z.object({
  events: z
    .array(z.enum(EVENT_TYPES))
    .min(1)
    .default(["entry.create"])
    .meta({
      title: "Trigger On",
      labels: {
        "*": "All Events",
        "entry.create": "Entry Created",
        "entry.update": "Entry Updated",
        "entry.delete": "Entry Deleted",
        "entry.publish": "Entry Published",
        "entry.unpublish": "Entry Unpublished",
        "media.create": "Media Created",
        "media.update": "Media Updated",
        "media.delete": "Media Deleted",
        "review-workflows.updateEntryStage": "Review Stage Changed",
        "releases.publish": "Release Published",
      },
      hints: {
        "*": "All events that Strapi sends to this address",
        "entry.create": "An entry was created",
        "entry.update": "An entry changed",
        "entry.delete": "An entry was deleted",
        "entry.publish": "An entry was published. It needs Draft & Publish",
        "entry.unpublish": "An entry was unpublished. It needs Draft & Publish",
        "media.create": "A file was uploaded to the media library",
        "media.update": "The data of a file changed",
        "media.delete": "A file was deleted from the media library",
        "review-workflows.updateEntryStage": "An entry moved to another review stage. Enterprise",
        "releases.publish": "A release was published. Growth and Enterprise plans",
      },
    }),
  contentTypes: z.string().default("").meta({
    title: "Content Types",
    placeholder: "article, api::article.article",
    description:
      "Only for entry events. Names or UIDs with commas between. Empty means all content types",
  }),
});

export type StrapiTriggerConfig = z.output<typeof triggerConfig>;

/**
 * The value of a header. The SDK types do not say that the keys are lowercase, so this
 * looks for the name in any case.
 */
export function headerOf(headers: Record<string, string>, name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

/** Compares two secrets in constant time. The hashes have the same length for any input. */
export function sameSecret(given: string | undefined, wanted: string): boolean {
  if (given === undefined) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(wanted).digest();
  return timingSafeEqual(a, b);
}

const names = (value: string): string[] =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

/** Decides about a request that has a valid secret. */
export function checkStrapiEvent(
  config: StrapiTriggerConfig,
  rawBody: string,
  eventHeader?: string,
): WebhookVerdict {
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return { verdict: "ignore" };
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return { verdict: "ignore" };
  }
  const body = payload as Record<string, unknown>;
  const event = typeof body.event === "string" ? body.event : eventHeader;
  if (typeof event !== "string") return { verdict: "ignore" };
  if (!config.events.includes("*") && !(config.events as readonly string[]).includes(event)) {
    return { verdict: "ignore" };
  }
  const wanted = names(config.contentTypes);
  if (wanted.length > 0 && event.startsWith("entry.")) {
    const model = typeof body.model === "string" ? body.model : "";
    const uid = typeof body.uid === "string" ? body.uid : "";
    if (!wanted.includes(model) && !wanted.includes(uid)) return { verdict: "ignore" };
  }
  return {
    verdict: "accept",
    input: {
      event,
      createdAt: typeof body.createdAt === "string" ? body.createdAt : null,
      model: typeof body.model === "string" ? body.model : null,
      uid: typeof body.uid === "string" ? body.uid : null,
      // The object of the event: the entry, the file, or (for a review stage) the entity.
      data: body.entry ?? body.media ?? body.entity ?? body.release ?? null,
      // Only for a review stage change.
      workflow: body.workflow ?? null,
      // Only for a release.
      isPublished: typeof body.isPublished === "boolean" ? body.isPublished : null,
    },
  };
}

export default defineNode({
  type: "trigger.strapi",
  label: "Strapi Trigger",
  description: "Start the workflow when an entry or a file changes in Strapi",
  category: "trigger",
  app: "Strapi",
  icon: "Database01Icon",
  iconUrl: STRAPI_ICON,
  config: triggerConfig,
  defaultConfig: { events: ["entry.create"], contentTypes: "" },
  credentialTypes: [STRAPI_API_TOKEN, STRAPI_PASSWORD],
  ports: { in: [], out: ["out"] },
  subtitle: (config) =>
    Array.isArray(config.events) ? `Events: ${config.events.join(", ")}` : undefined,
  // The input has the keys event, createdAt, model, uid, data, workflow, and isPublished.
  run: ({ input }) => ({ port: "out", data: input }),
  webhook: {
    // Strapi has no public API to make a webhook. A person makes it in the admin panel.
    async receive({ config: raw, credential, request }) {
      let secret: string | undefined;
      let header: string;
      try {
        const access = strapiAccess(credential);
        secret = access.webhookSecret;
        header = access.webhookHeader;
      } catch {
        return { verdict: "forbidden", status: 401 };
      }
      // Without the secret, the node cannot check the request, so it refuses all requests.
      if (!secret || !sameSecret(headerOf(request.headers, header), secret)) {
        return { verdict: "forbidden", status: 401 };
      }
      return checkStrapiEvent(
        triggerConfig.parse(raw),
        request.rawBody ?? "",
        headerOf(request.headers, "x-strapi-event"),
      );
    },
  },
});
