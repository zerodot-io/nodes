// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, readBinary } from "@zerodot/node-sdk";
import {
  type Call,
  type CallOptions,
  callGhost,
  callGhostList,
  GHOST_ADMIN_CREDENTIAL,
  GHOST_CONTENT_CREDENTIAL,
  type GhostAccess,
  ghostAccess,
  type Multipart,
} from "./api";
import { ghostConfig } from "./config";
import { GHOST_ICON } from "./icon";
import { buildRequest, type GhostRequest } from "./request";

/** Ghost puts the item in a list under the name of the resource. This gives the item. */
export function unwrap(answer: Record<string, unknown>, key: string): unknown {
  if (Object.keys(answer).length === 0) return { success: true };
  const found = answer[key];
  if (Array.isArray(found)) return found.length === 1 ? found[0] : found;
  return found ?? answer;
}

/** The most bytes of an image that the node downloads. */
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  svg: "image/svg+xml",
  webp: "image/webp",
  ico: "image/x-icon",
};
const typeOfName = (name: string): string =>
  IMAGE_TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

/** The file of an upload: from the binary data of the input, or from an address. */
export async function imageOf(
  upload: NonNullable<GhostRequest["upload"]>,
  input: unknown,
  options: CallOptions,
): Promise<Multipart["file"]> {
  if (upload.source === "binary") {
    const file = readBinary(input, upload.property);
    const name = upload.fileName ?? file.fileName;
    if (!name) {
      throw new Error('A file name is needed to upload the image. Set "fileName"');
    }
    return { name, mimeType: file.mimeType, bytes: Buffer.from(file.data, "base64") };
  }
  if (!upload.url) throw new Error('Ghost image.upload needs "imageUrl"');
  const url = new URL(upload.url);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error('"imageUrl" must start with https:// or http://');
  }
  const response = await fetch(url, {
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (!response.ok) throw new Error(`The download of the image failed (${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("The image is too large");
  const name = upload.fileName ?? decodeURIComponent(url.pathname.split("/").pop() || "image.png");
  const header = response.headers.get("content-type")?.split(";")[0]?.trim();
  return {
    name,
    mimeType: header?.startsWith("image/") ? header : typeOfName(name),
    bytes,
  };
}

/** Gets the time of the last change of an item. Ghost needs it for an update. */
async function updatedAtOf(
  access: GhostAccess,
  call: Call,
  key: string,
  options: CallOptions,
): Promise<string> {
  const answer = await callGhost(access, call, options);
  const items = answer[key];
  const item = Array.isArray(items) ? (items[0] as Record<string, unknown> | undefined) : undefined;
  if (typeof item?.updated_at !== "string") {
    throw new Error("Ghost did not give the time of the last change of the item");
  }
  return item.updated_at;
}

export default defineNode({
  type: "ghost.api",
  label: "Ghost",
  description: "Manage posts, pages, tags, tiers, newsletters, members, and images in Ghost",
  category: "integration",
  app: "Ghost",
  actions: [
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Get a post", config: { resource: "post", operation: "get" } },
    { label: "Get many posts", config: { resource: "post", operation: "getAll" } },
    { label: "Update a post", config: { resource: "post", operation: "update" } },
    { label: "Delete a post", config: { resource: "post", operation: "delete" } },
    { label: "Copy a post", config: { resource: "post", operation: "copy" } },
    { label: "Create a page", config: { resource: "page", operation: "create" } },
    { label: "Get a page", config: { resource: "page", operation: "get" } },
    { label: "Get many pages", config: { resource: "page", operation: "getAll" } },
    { label: "Update a page", config: { resource: "page", operation: "update" } },
    { label: "Delete a page", config: { resource: "page", operation: "delete" } },
    { label: "Copy a page", config: { resource: "page", operation: "copy" } },
    { label: "Create a tag", config: { resource: "tag", operation: "create" } },
    { label: "Get a tag", config: { resource: "tag", operation: "get" } },
    { label: "Get many tags", config: { resource: "tag", operation: "getAll" } },
    { label: "Update a tag", config: { resource: "tag", operation: "update" } },
    { label: "Delete a tag", config: { resource: "tag", operation: "delete" } },
    { label: "Create a tier", config: { resource: "tier", operation: "create" } },
    { label: "Get a tier", config: { resource: "tier", operation: "get" } },
    { label: "Get many tiers", config: { resource: "tier", operation: "getAll" } },
    { label: "Update a tier", config: { resource: "tier", operation: "update" } },
    { label: "Create a newsletter", config: { resource: "newsletter", operation: "create" } },
    { label: "Get a newsletter", config: { resource: "newsletter", operation: "get" } },
    { label: "Get many newsletters", config: { resource: "newsletter", operation: "getAll" } },
    { label: "Update a newsletter", config: { resource: "newsletter", operation: "update" } },
    { label: "Create an offer", config: { resource: "offer", operation: "create" } },
    { label: "Get an offer", config: { resource: "offer", operation: "get" } },
    { label: "Get many offers", config: { resource: "offer", operation: "getAll" } },
    { label: "Update an offer", config: { resource: "offer", operation: "update" } },
    { label: "Create a member", config: { resource: "member", operation: "create" } },
    { label: "Get a member", config: { resource: "member", operation: "get" } },
    { label: "Get many members", config: { resource: "member", operation: "getAll" } },
    { label: "Update a member", config: { resource: "member", operation: "update" } },
    { label: "Delete a member", config: { resource: "member", operation: "delete" } },
    { label: "Get a user", config: { resource: "user", operation: "get" } },
    { label: "Get many users", config: { resource: "user", operation: "getAll" } },
    { label: "Upload an image", config: { resource: "image", operation: "upload" } },
    { label: "Get the site", config: { resource: "site", operation: "get" } },
    { label: "Create a webhook", config: { resource: "webhook", operation: "create" } },
    { label: "Update a webhook", config: { resource: "webhook", operation: "update" } },
    { label: "Delete a webhook", config: { resource: "webhook", operation: "delete" } },
    {
      label: "Get many posts (Content API)",
      config: { source: "contentApi", resource: "post", operation: "getAll" },
    },
    {
      label: "Get an author (Content API)",
      config: { source: "contentApi", resource: "author", operation: "get" },
    },
    {
      label: "Get the settings (Content API)",
      config: { source: "contentApi", resource: "settings", operation: "get" },
    },
  ],
  icon: "Edit02Icon",
  iconUrl: GHOST_ICON,
  config: ghostConfig,
  defaultConfig: {
    source: "adminApi",
    resource: "post",
    operation: "create",
    identifyBy: "id",
    itemId: "",
    title: "",
    content: "",
    contentFormat: "html",
    postFields: {},
    tagFields: {},
    tierFields: {},
    newsletterFields: {},
    offerFields: {},
    memberFields: {},
    webhookFields: {},
    imageSource: "binary",
    binaryPropertyName: "data",
    purpose: "image",
    getOptions: {},
    listOptions: {},
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [GHOST_ADMIN_CREDENTIAL, GHOST_CONTENT_CREDENTIAL],
  // The API field says which credential type the user picks.
  credentialRules: {
    [GHOST_ADMIN_CREDENTIAL]: { showWhen: { source: ["adminApi"] } },
    [GHOST_CONTENT_CREDENTIAL]: { showWhen: { source: ["contentApi"] } },
  },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "post")}: ${config.operation}`
      : undefined,
  async run({ config, input, credential, signal }) {
    const access = ghostAccess(credential, config.source === "adminApi" ? "admin" : "content");
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callGhostList(
        access,
        request.call,
        request.key,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const call: Call = { ...request.call };
    if (request.prefetch) {
      const updatedAt = await updatedAtOf(access, request.prefetch.call, request.key, options);
      const items = call.body?.[request.key];
      if (Array.isArray(items) && items[0] && typeof items[0] === "object") {
        call.body = { [request.key]: [{ ...items[0], updated_at: updatedAt }] };
      }
    }
    if (request.upload) {
      call.multipart = {
        fields: { purpose: config.purpose, ref: config.ref?.trim() ?? "" },
        file: await imageOf(request.upload, input, options),
      };
    }

    const answer = await callGhost(access, call, options);
    // A delete has no answer body. An empty answer says that the call worked.
    return { port: "out", data: unwrap(answer, request.key) };
  },
});
