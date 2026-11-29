// SPDX-License-Identifier: AGPL-3.0-only
import { isRecord } from "@zerodot/node-sdk";
import type { PostBridgeRequest } from "./api";
import {
  MEDIA_TYPES,
  PLATFORMS,
  POST_STATUSES,
  type PostBridgeConfig,
  UPLOAD_MIME_TYPES,
} from "./config";

const seg = encodeURIComponent;

/** Split text with commas. Empty items go away. */
export const listOf = (value: string | undefined): string[] =>
  value
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean) ?? [];

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || value === "") throw new Error(`"${name}" is needed to ${operation}`);
  return value;
};

const compact = (body: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

/** A list of words that must be in a known set. */
function known(value: string | undefined, allowed: readonly string[], name: string) {
  const items = listOf(value);
  for (const item of items) {
    if (!allowed.includes(item)) {
      throw new Error(`"${item}" is not a value for "${name}". Use: ${allowed.join(", ")}`);
    }
  }
  return items.length > 0 ? items : undefined;
}

const orNone = <T>(items: T[]): T[] | undefined => (items.length > 0 ? items : undefined);

/** The IDs of social accounts are numbers. */
function accountIds(value: string | undefined, name: string): number[] {
  return listOf(value).map((item) => {
    if (!/^\d+$/.test(item)) throw new Error(`"${item}" is not a social account ID in "${name}"`);
    return Number(item);
  });
}

function accountId(value: string | undefined, operation: string): string {
  const id = need(value?.trim(), "id", operation);
  if (!/^\d+$/.test(id)) throw new Error(`The social account ID must be a number. Got "${id}"`);
  return id;
}

/** Read JSON text that must be an object. Empty text gives nothing. */
export function jsonObjectOf(
  value: string | undefined,
  name: string,
): Record<string, unknown> | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`"${name}" is not valid JSON`);
  }
  if (!isRecord(parsed)) throw new Error(`"${name}" must be a JSON object`);
  return parsed;
}

function isoDate(value: string | undefined, name: string): string {
  const text = need(value?.trim(), name, "publish at a date and time");
  if (Number.isNaN(Date.parse(text))) {
    throw new Error(`"${name}" is not a date. Use ISO 8601, for example 2026-12-31T23:59:00Z`);
  }
  return text;
}

/** The IDs of media that the node uploaded before the call. */
export type RequestExtras = { uploadedMedia?: string[] };

/** The API call for one operation, without the network. A list returns `list: true`. */
export function buildRequest(
  c: PostBridgeConfig,
  extras: RequestExtras = {},
): PostBridgeRequest & { list?: boolean } {
  const op = `${c.resource}.${c.operation}`;
  const id = () => seg(need(c.id?.trim(), "id", op));

  switch (op) {
    // Posts
    case "post.create": {
      const media = [...listOf(c.media), ...(extras.uploadedMedia ?? [])];
      const caption = c.caption ?? "";
      if (caption === "" && !c.isDraft) throw new Error(`"caption" is needed to ${op}`);
      const accounts = accountIds(c.socialAccounts, "socialAccounts");
      if (accounts.length === 0) throw new Error(`"socialAccounts" is needed to ${op}`);
      if (c.scheduleMode === "at" && c.scheduledAt === undefined) {
        throw new Error(`"scheduledAt" is needed to ${op} at a date and time`);
      }
      return {
        method: "POST",
        path: "/v1/posts",
        body: compact({
          caption: caption === "" ? undefined : caption,
          social_accounts: accounts,
          media: orNone(media),
          media_urls: orNone(listOf(c.mediaUrls)),
          scheduled_at: c.scheduleMode === "at" ? isoDate(c.scheduledAt, "scheduledAt") : undefined,
          use_queue:
            c.scheduleMode === "queue"
              ? c.queueTimezone?.trim()
                ? { timezone: c.queueTimezone.trim() }
                : true
              : undefined,
          is_draft: c.isDraft ? true : undefined,
          // The default is true, so only a false value goes to the API.
          processing_enabled: c.processingEnabled ? undefined : false,
          platform_configurations: jsonObjectOf(c.platformConfigurations, "platformConfigurations"),
          account_configurations: jsonObjectOf(c.accountConfigurations, "accountConfigurations"),
        }),
      };
    }
    case "post.getAll":
      return {
        method: "GET",
        path: "/v1/posts",
        query: {
          platform: known(c.platforms, PLATFORMS, "platforms"),
          status: known(c.statuses, POST_STATUSES, "statuses"),
        },
        list: true,
      };
    case "post.get":
      return { method: "GET", path: `/v1/posts/${id()}` };
    case "post.update": {
      const accounts = accountIds(c.socialAccounts, "socialAccounts");
      const body = compact({
        caption: c.caption === "" ? undefined : c.caption,
        social_accounts: orNone(accounts),
        media: orNone(listOf(c.media)),
        media_urls: orNone(listOf(c.mediaUrls)),
        // A scheduled post needs `scheduled_at` on each update. A null value posts it now.
        scheduled_at:
          c.updateScheduleMode === "at"
            ? isoDate(c.scheduledAtUpdate, "scheduledAtUpdate")
            : c.updateScheduleMode === "now"
              ? null
              : undefined,
        is_draft: c.draftState === "draft" ? true : c.draftState === "send" ? false : undefined,
        processing_enabled: c.processingEnabled ? undefined : false,
        platform_configurations: jsonObjectOf(c.platformConfigurations, "platformConfigurations"),
        account_configurations: jsonObjectOf(c.accountConfigurations, "accountConfigurations"),
      });
      if (Object.keys(body).length === 0) throw new Error(`A field to change is needed to ${op}`);
      return { method: "PATCH", path: `/v1/posts/${id()}`, body };
    }
    case "post.delete":
      return { method: "DELETE", path: `/v1/posts/${id()}` };

    // Media
    case "media.createUploadUrl":
      return {
        method: "POST",
        path: "/v1/media/create-upload-url",
        body: uploadUrlBody(
          need(c.fileName, "fileName", op),
          need(c.mimeType, "mimeType", op),
          need(c.sizeBytes, "sizeBytes", op),
        ),
      };
    case "media.getAll":
      return {
        method: "GET",
        path: "/v1/media",
        query: {
          post_id: orNone(listOf(c.postIds)),
          type: known(c.mediaTypes, MEDIA_TYPES, "mediaTypes"),
        },
        list: true,
      };
    case "media.get":
      return { method: "GET", path: `/v1/media/${id()}` };
    case "media.delete":
      return { method: "DELETE", path: `/v1/media/${id()}` };

    // Social accounts
    case "socialAccount.getAll":
      return {
        method: "GET",
        path: "/v1/social-accounts",
        query: {
          platform: orNone(listOf(c.platforms)),
          username: orNone(listOf(c.usernames)),
          external_ref: c.externalRef?.trim(),
          workspace_id: c.workspaceId?.trim(),
        },
        list: true,
      };
    case "socialAccount.get":
      return { method: "GET", path: `/v1/social-accounts/${accountId(c.id, op)}` };
    case "socialAccount.disconnect":
      return { method: "DELETE", path: `/v1/social-accounts/${accountId(c.id, op)}` };
    case "socialAccount.createConnectLink":
      return {
        method: "POST",
        path: "/v1/social-accounts/connect-link",
        body: compact({
          platform: c.connectPlatform,
          return_url: need(c.returnUrl?.trim(), "returnUrl", op),
          external_ref: c.externalRef?.trim() || undefined,
          expires_in: c.expiresIn,
        }),
      };
    case "socialAccount.searchInstagramAudio":
      return {
        method: "GET",
        path: `/v1/social-accounts/${accountId(c.id, op)}/instagram-audio`,
        query: { query: c.audioQuery?.trim(), type: c.audioType },
      };

    // Post results
    case "postResult.getAll":
      return {
        method: "GET",
        path: "/v1/post-results",
        query: { post_id: orNone(listOf(c.postIds)), platform: orNone(listOf(c.platforms)) },
        list: true,
      };
    case "postResult.get":
      return { method: "GET", path: `/v1/post-results/${id()}` };

    // Analytics
    case "analytics.getAll":
      return {
        method: "GET",
        path: "/v1/analytics",
        query: {
          platform: c.analyticsPlatform?.trim(),
          post_result_id: orNone(listOf(c.postResultIds)),
          timeframe: c.timeframe?.trim(),
          media_type: c.analyticsMediaType,
        },
        list: true,
      };
    case "analytics.get":
      return { method: "GET", path: `/v1/analytics/${id()}` };
    case "analytics.getDaily":
      return { method: "GET", path: `/v1/analytics/${id()}/daily` };
    case "analytics.sync":
      return {
        method: "POST",
        path: "/v1/analytics/sync",
        query: { platform: c.analyticsPlatform?.trim() },
      };
  }
  throw new Error(`Unknown Post Bridge operation "${op}"`);
}

/** The body of the call that makes an upload URL. */
export function uploadUrlBody(name: string, mimeType: string, sizeBytes: number) {
  if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(mimeType)) {
    throw new Error(
      `Post Bridge cannot upload "${mimeType}". Use: ${UPLOAD_MIME_TYPES.join(", ")}`,
    );
  }
  return { name, mime_type: mimeType, size_bytes: sizeBytes };
}
