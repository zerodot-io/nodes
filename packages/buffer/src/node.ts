// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  at,
  BUFFER_CREDENTIAL,
  bufferAccess,
  callBuffer,
  callBufferList,
  throwTypedError,
} from "./api";
import { bufferConfig } from "./config";
import { BUFFER_ICON } from "./icon";
import { buildRequest } from "./request";

/** The answer of a union has `__typename`. The user needs only the data. */
function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean);
  if (typeof value !== "object" || value === null) return value;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([key]) => key !== "__typename")
    .map(([key, item]) => [key, clean(item)] as const);
  return Object.fromEntries(entries);
}

export default defineNode({
  type: "buffer.api",
  label: "Buffer",
  description: "Create, schedule, and manage posts, ideas, tags, notes, and channels in Buffer",
  category: "integration",
  app: "Buffer",
  // The names of the actions of the Buffer node.
  actions: [
    { label: "Get the account", config: { resource: "account", operation: "get" } },
    { label: "Get many organizations", config: { resource: "organization", operation: "getAll" } },
    { label: "Get a channel", config: { resource: "channel", operation: "get" } },
    { label: "Get many channels", config: { resource: "channel", operation: "getAll" } },
    {
      label: "Get the daily posting limits of channels",
      config: { resource: "channel", operation: "getDailyPostingLimits" },
    },
    { label: "Shorten a link", config: { resource: "channel", operation: "shortenLink" } },
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Get a post", config: { resource: "post", operation: "get" } },
    { label: "Get many posts", config: { resource: "post", operation: "getAll" } },
    { label: "Update a post", config: { resource: "post", operation: "update" } },
    { label: "Delete a post", config: { resource: "post", operation: "delete" } },
    { label: "Publish a post now", config: { resource: "post", operation: "publishNow" } },
    { label: "Move a post in the queue", config: { resource: "post", operation: "moveInQueue" } },
    {
      label: "Get aggregated post metrics",
      config: { resource: "post", operation: "getAggregatedMetrics" },
    },
    { label: "Create an idea", config: { resource: "idea", operation: "create" } },
    { label: "Get many ideas", config: { resource: "idea", operation: "getAll" } },
    { label: "Get many idea groups", config: { resource: "idea", operation: "getGroups" } },
    { label: "Create a tag", config: { resource: "tag", operation: "create" } },
    { label: "Get a tag", config: { resource: "tag", operation: "get" } },
    { label: "Get many tags", config: { resource: "tag", operation: "getAll" } },
    { label: "Update a tag", config: { resource: "tag", operation: "update" } },
    { label: "Delete a tag", config: { resource: "tag", operation: "delete" } },
    { label: "Create a content item", config: { resource: "contentItem", operation: "create" } },
    {
      label: "Create a content item draft",
      config: { resource: "contentItem", operation: "createDraft" },
    },
    { label: "Get a content item", config: { resource: "contentItem", operation: "get" } },
    { label: "Get many content items", config: { resource: "contentItem", operation: "getAll" } },
    { label: "Update a content item", config: { resource: "contentItem", operation: "update" } },
    {
      label: "Update the draft of a content item",
      config: { resource: "contentItem", operation: "updateDraft" },
    },
    {
      label: "Promote a draft to posts",
      config: { resource: "contentItem", operation: "promoteDraft" },
    },
    { label: "Delete a content item", config: { resource: "contentItem", operation: "delete" } },
    {
      label: "Add a post to a content item",
      config: { resource: "contentItem", operation: "addPost" },
    },
    {
      label: "Remove a post from a content item",
      config: { resource: "contentItem", operation: "removePost" },
    },
    { label: "Create a note", config: { resource: "note", operation: "create" } },
    { label: "Get many notes", config: { resource: "note", operation: "getAll" } },
    { label: "Update a note", config: { resource: "note", operation: "update" } },
    { label: "Delete a note", config: { resource: "note", operation: "delete" } },
    { label: "Get many team members", config: { resource: "teamMember", operation: "getAll" } },
    { label: "Create a snippet", config: { resource: "snippet", operation: "create" } },
    { label: "Get many snippets", config: { resource: "snippet", operation: "getAll" } },
    { label: "Update a snippet", config: { resource: "snippet", operation: "update" } },
    { label: "Delete a snippet", config: { resource: "snippet", operation: "delete" } },
    { label: "Create a post template", config: { resource: "template", operation: "create" } },
    { label: "Get a post template", config: { resource: "template", operation: "get" } },
    { label: "Get many post templates", config: { resource: "template", operation: "getAll" } },
    { label: "Update a post template", config: { resource: "template", operation: "update" } },
    { label: "Delete a post template", config: { resource: "template", operation: "delete" } },
    { label: "Get many assets", config: { resource: "asset", operation: "getAll" } },
    {
      label: "Create a Pinterest board",
      config: { resource: "pinterestBoard", operation: "create" },
    },
    {
      label: "Refresh the Pinterest boards of a channel",
      config: { resource: "pinterestBoard", operation: "refresh" },
    },
    { label: "Get Instagram audio", config: { resource: "instagramAudio", operation: "get" } },
    {
      label: "Search Instagram audio",
      config: { resource: "instagramAudio", operation: "search" },
    },
    {
      label: "Get trending Instagram audio",
      config: { resource: "instagramAudio", operation: "getTrending" },
    },
  ],
  icon: "Share08Icon",
  iconUrl: BUFFER_ICON,
  config: bufferConfig,
  defaultConfig: {
    resource: "post",
    operation: "getAll",
    sortDirection: "desc",
    lockedFilter: "any",
    position: "top",
    audioType: "music",
    saveToDraft: false,
    needsApproval: false,
    aiAssisted: false,
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [BUFFER_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "post")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = bufferAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.connection) {
      const items = await callBufferList(
        access,
        request,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: clean(items) as unknown[] };
    }

    const data = await callBuffer(access, request, options);
    let result = at(data, request.result);
    if (request.typed) throwTypedError(result);
    if (request.pick) result = at(result, request.pick) ?? result;
    const out = clean(result);
    // A call with no data back, for example a delete of a content item.
    const empty = typeof out === "object" && out !== null && Object.keys(out).length === 0;
    return {
      port: "out",
      data: out === null || out === undefined || empty ? { success: true } : out,
    };
  },
});
