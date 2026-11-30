// SPDX-License-Identifier: AGPL-3.0-only
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  defineNode,
  type WebhookContext,
  type WebhookRequest,
  type WebhookVerdict,
} from "@zerodot/node-sdk";
import { z } from "zod";
import {
  APIFY_API_CREDENTIAL,
  APIFY_OAUTH2_CREDENTIAL,
  type ApifyAccess,
  ApifyError,
  apifyAccess,
  type CallOptions,
  callApify,
  dataOf,
  segment,
} from "./api";
import {
  ACTOR_SOURCE_LABELS,
  ACTOR_SOURCES,
  AUTHENTICATION_LABELS,
  AUTHENTICATIONS,
} from "./config";
import { APIFY_ICON } from "./icon";
import {
  ACTOR_URL_PATTERN,
  listActors,
  listActorTasks,
  loadField,
  TASK_URL_PATTERN,
} from "./loaders";
import { rawId } from "./request";

const TIMEOUT_MS = 15_000;

/** The run events that Apify has. The value `any` means all of them. */
export const RUN_EVENTS = [
  "ACTOR.RUN.SUCCEEDED",
  "ACTOR.RUN.FAILED",
  "ACTOR.RUN.TIMED_OUT",
  "ACTOR.RUN.ABORTED",
] as const;
export const EVENT_TYPES = [
  "ACTOR.RUN.ABORTED",
  "any",
  "ACTOR.RUN.FAILED",
  "ACTOR.RUN.SUCCEEDED",
  "ACTOR.RUN.TIMED_OUT",
] as const;

export const triggerConfig = z.object({
  authentication: z
    .enum(AUTHENTICATIONS)
    .default("apifyApi")
    .meta({
      title: "Authentication",
      description: "Choose which authentication method to use",
      labels: AUTHENTICATION_LABELS,
      hints: {
        apifyApi: "Use an API token from Apify Console",
        apifyOAuth2Api: "Sign in with an Apify account",
      },
    }),
  resource: z
    .enum(["actor", "task"])
    .default("actor")
    .meta({
      title: "Resource to Watch",
      description: "Start the workflow when a run of an Actor or of a task ends",
      labels: { actor: "Actor", task: "Task" },
      hints: { actor: "Watch the runs of one Actor", task: "Watch the runs of one saved task" },
    }),
  actorSource: z
    .enum(ACTOR_SOURCES)
    .default("recentlyUsed")
    .meta({
      showWhen: { resource: ["actor"] },
      title: "Actor Source",
      description: "Choose whether to pick from your recently used Actors or from Apify Store",
      labels: ACTOR_SOURCE_LABELS,
    }),
  actorId: z
    .string()
    .optional()
    .meta({
      showWhen: { resource: ["actor"] },
      title: "Actor",
      description:
        'The ID of the Actor, as "username~actor-name" or a plain Actor ID. A URL from Apify Console works too',
      placeholder: "janedoe~my-actor",
      ...loadField({
        loadOptions: "actors",
        dependsOn: ["actorSource"],
        searchable: true,
        urlPattern: ACTOR_URL_PATTERN,
      }),
    }),
  actorTaskId: z
    .string()
    .optional()
    .meta({
      showWhen: { resource: ["task"] },
      title: "Saved Tasks Name or ID",
      description:
        'The ID of the task to watch, as "username~task-name" or a plain task ID. A URL from Apify Console works too',
      placeholder: "janedoe~my-task",
      ...loadField({ loadOptions: "actorTasks", searchable: true, urlPattern: TASK_URL_PATTERN }),
    }),
  eventType: z
    .array(z.enum(EVENT_TYPES))
    .min(1)
    .default(["ACTOR.RUN.SUCCEEDED"])
    .meta({
      title: "Event Type",
      description: "The status of the run that starts the workflow",
      labels: {
        "ACTOR.RUN.ABORTED": "Aborted",
        any: "Any",
        "ACTOR.RUN.FAILED": "Failed",
        "ACTOR.RUN.SUCCEEDED": "Succeeded",
        "ACTOR.RUN.TIMED_OUT": "Timed Out",
      },
      hints: {
        "ACTOR.RUN.ABORTED": "The run was aborted",
        any: "The run ended in any way",
        "ACTOR.RUN.FAILED": "The run failed",
        "ACTOR.RUN.SUCCEEDED": "The run ended with success",
        "ACTOR.RUN.TIMED_OUT": "The run took more time than its limit",
      },
    }),
});

export type ApifyTriggerConfig = z.output<typeof triggerConfig>;

/** The events to watch. `any` gives all four run events. */
export function normalizeEventTypes(selected: readonly string[]): string[] {
  return selected.includes("any") ? [...RUN_EVENTS] : [...selected];
}

/** The ID of the Actor or the task to watch. */
export function watchedId(config: ApifyTriggerConfig): string {
  return config.resource === "task"
    ? rawId(config.actorTaskId, "actorTaskId", "trigger", "actorTask")
    : rawId(config.actorId, "actorId", "trigger", "actor");
}

/** The condition of the webhook: the Actor or the task. */
export function conditionOf(config: ApifyTriggerConfig): Record<string, string> {
  const id = watchedId(config);
  return config.resource === "task" ? { actorTaskId: id } : { actorId: id };
}

/**
 * Apify keeps one webhook for one key. The key has the address, so two workflows that watch the
 * same Actor each get their own webhook.
 */
export function idempotencyKey(config: ApifyTriggerConfig, url: string): string {
  const events = normalizeEventTypes(config.eventType).sort().join(",");
  const raw = `${config.resource}:${watchedId(config)}:${events}:${url}`;
  return createHash("sha256").update(raw).digest("hex");
}

/**
 * Decides about a request. Apify has no signature for a webhook. The secret address is the check.
 * A body with an event that the config does not list is ignored.
 */
export function checkApifyEvent(
  config: ApifyTriggerConfig,
  request: Pick<WebhookRequest, "method" | "body"> & { headers?: Record<string, string> },
  secret?: string | null,
): WebhookVerdict {
  if (request.method.toUpperCase() !== "POST") {
    return { verdict: "ignore", response: { status: 200, body: { ok: true } } };
  }
  // Apify sends the secret header that the webhook has. A request without it is not from Apify.
  const sent = headerOf(request.headers, SECRET_HEADER);
  if (!secret || !sent || !sameText(sent, secret)) return { verdict: "forbidden", status: 401 };
  const body = typeof request.body === "object" && request.body !== null ? request.body : {};
  const eventType = (body as { eventType?: unknown }).eventType;
  if (typeof eventType !== "string") {
    return { verdict: "ignore", response: { status: 200, body: { ok: true } } };
  }
  if (!normalizeEventTypes(config.eventType).includes(eventType)) {
    return { verdict: "ignore", response: { status: 200, body: { ok: true } } };
  }
  return { verdict: "accept", input: body };
}

/** The header that has the secret of the webhook. */
export const SECRET_HEADER = "x-zerodot-webhook-secret";

function headerOf(headers: Record<string, string> | undefined, name: string): string | undefined {
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() === name) return value;
  }
  return undefined;
}

/** Compares two texts in constant time. */
function sameText(a: string, b: string): boolean {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

type HookState = { webhookId: string; secret: string };

/** Deletes a webhook. A webhook that is gone already is fine. */
async function deleteHook(access: ApifyAccess, webhookId: string, options: CallOptions) {
  try {
    await callApify(
      access,
      { method: "DELETE", path: `/v2/webhooks/${segment(webhookId, "webhookId")}` },
      options,
    );
  } catch (error) {
    if (!(error instanceof ApifyError && error.status === 404)) throw error;
  }
}

/** Removes each webhook of the account that has this address. It reads all pages first. */
async function removeHooks(access: ApifyAccess, url: string, options: CallOptions) {
  const PAGE = 1000;
  const found: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const answer = await callApify(
      access,
      { method: "GET", path: "/v2/webhooks", query: { limit: PAGE, offset } },
      options,
    );
    const items = dataOf(answer).items;
    const page = (Array.isArray(items) ? items : []) as { id?: string; requestUrl?: string }[];
    for (const hook of page) if (hook.requestUrl === url && hook.id) found.push(hook.id);
    if (page.length < PAGE) break;
  }
  for (const id of found) await deleteHook(access, id, options);
}

export default defineNode({
  type: "trigger.apify",
  label: "Apify Trigger",
  description: "Start the workflow when a run of an Apify Actor or task ends",
  category: "trigger",
  app: "Apify",
  icon: "Globe02Icon",
  iconUrl: APIFY_ICON,
  config: triggerConfig,
  defaultConfig: {
    authentication: "apifyApi",
    resource: "actor",
    actorId: "",
    eventType: ["ACTOR.RUN.SUCCEEDED"],
  },
  // The credential makes and removes the webhook at Apify.
  credentialTypes: [APIFY_API_CREDENTIAL, APIFY_OAUTH2_CREDENTIAL],
  credentialRules: {
    [APIFY_API_CREDENTIAL]: { showWhen: { authentication: ["apifyApi"] } },
    [APIFY_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["apifyOAuth2Api"] } },
  },
  ports: { in: [], out: ["out"] },
  subtitle: (config) => {
    const id = config.resource === "task" ? config.actorTaskId : config.actorId;
    const events = Array.isArray(config.eventType) ? config.eventType.join(", ") : "";
    return typeof id === "string" && id !== "" ? `${id}: ${events}` : events || undefined;
  },
  // The input is the body that Apify sends: { userId, createdAt, eventType, eventData, resource }.
  run: ({ input }) => ({ port: "out", data: input }),
  webhook: {
    async receive({ config: raw, request, state }) {
      const saved = state as Partial<HookState> | null | undefined;
      return checkApifyEvent(triggerConfig.parse(raw), request, saved?.secret);
    },

    /** Makes the webhook at Apify. A webhook with this address is removed first. */
    async activate({ config: raw, credential, url, signal }: WebhookContext) {
      const config = triggerConfig.parse(raw);
      const access = apifyAccess(credential);
      const options: CallOptions = { signal };
      const condition = conditionOf(config);
      await removeHooks(access, url, options);
      const secret = randomBytes(32).toString("hex");
      const answer = dataOf(
        await callApify(
          access,
          {
            method: "POST",
            path: "/v2/webhooks",
            body: {
              eventTypes: normalizeEventTypes(config.eventType),
              requestUrl: url,
              condition,
              idempotencyKey: idempotencyKey(config, url),
              // Apify sends this header with each call. `receive` checks it.
              headersTemplate: JSON.stringify({ [SECRET_HEADER]: secret }),
            },
            timeoutMs: TIMEOUT_MS,
          },
          options,
        ),
      );
      if (typeof answer.id !== "string")
        throw new Error("Apify did not give the ID of the webhook");
      return { webhookId: answer.id, secret } satisfies HookState;
    },

    /** Removes the webhook. A webhook that is gone already is fine. */
    async deactivate({ credential, url, state, signal }: WebhookContext) {
      const access = apifyAccess(credential);
      const options: CallOptions = { signal };
      const saved = state as HookState | null | undefined;
      if (saved?.webhookId) {
        await deleteHook(access, saved.webhookId, options);
      } else {
        await removeHooks(access, url, options);
      }
      return null;
    },
  },
  loadOptions: { actors: listActors, actorTasks: listActorTasks },
  webhookTest: {
    hint: "A test run makes a webhook at Apify for the test address. Run the Actor or the task to send an event",
  },
});
