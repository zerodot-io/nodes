// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { KARAKEEP_CREDENTIAL, karakeepAccess } from "./api";
import { karakeepConfig } from "./config";
import { KARAKEEP_ICON } from "./icon";
import { executeRequest } from "./request";

export default defineNode({
  type: "karakeep.api",
  label: "Karakeep",
  description: "Save and organize bookmarks in Karakeep",
  category: "integration",
  app: "Karakeep",
  actions: [
    { label: "Create a bookmark", config: { resource: "bookmark", operation: "create" } },
    { label: "Get a bookmark", config: { resource: "bookmark", operation: "get" } },
    { label: "List bookmarks", config: { resource: "bookmark", operation: "list" } },
    { label: "Search bookmarks", config: { resource: "bookmark", operation: "search" } },
    { label: "Delete a bookmark", config: { resource: "bookmark", operation: "delete" } },
    { label: "Create a list", config: { resource: "list", operation: "create" } },
    { label: "List lists", config: { resource: "list", operation: "list" } },
    { label: "Get bookmarks in a list", config: { resource: "list", operation: "getBookmarks" } },
    { label: "Add a bookmark to a list", config: { resource: "list", operation: "addBookmark" } },
    {
      label: "Remove a bookmark from a list",
      config: { resource: "list", operation: "removeBookmark" },
    },
    { label: "List tags", config: { resource: "tag", operation: "list" } },
    {
      label: "Attach tags to a bookmark",
      config: { resource: "tag", operation: "attachToBookmark" },
    },
    {
      label: "Detach tags from a bookmark",
      config: { resource: "tag", operation: "detachFromBookmark" },
    },
  ],
  icon: "Bookmark02Icon",
  iconUrl: KARAKEEP_ICON,
  config: karakeepConfig,
  defaultConfig: {
    resource: "bookmark",
    operation: "list",
    searchMode: "hybrid",
    sortOrder: "desc",
    includeContent: false,
    bookmarkType: "link",
    listType: "manual",
    returnAll: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [KARAKEEP_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "bookmark")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = karakeepAccess(credential);
    const data = await executeRequest(access, config, { signal });
    return { port: "out", data: data ?? { success: true } };
  },
});
