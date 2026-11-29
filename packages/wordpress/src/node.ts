// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, readBinary } from "@zerodot/node-sdk";
import { callWordPress, callWordPressList, WORDPRESS_CREDENTIAL, wordpressAccess } from "./api";
import { wordpressConfig } from "./config";
import { WORDPRESS_ICON } from "./icon";
import { buildRequest, uploadCall } from "./request";

/** An empty answer says that the call worked. */
export function unwrap(answer: unknown): unknown {
  if (answer && typeof answer === "object" && Object.keys(answer).length === 0) {
    return { success: true };
  }
  return answer;
}

export default defineNode({
  type: "wordpress.api",
  label: "WordPress",
  description: "Manage posts, pages, users, comments, media, plugins, and settings in WordPress",
  category: "integration",
  app: "WordPress",
  actions: [
    { label: "Create a post", config: { resource: "post", operation: "create" } },
    { label: "Get a post", config: { resource: "post", operation: "get" } },
    { label: "Get many posts", config: { resource: "post", operation: "getAll" } },
    { label: "Update a post", config: { resource: "post", operation: "update" } },
    { label: "Delete a post", config: { resource: "post", operation: "delete" } },
    { label: "Create a page", config: { resource: "page", operation: "create" } },
    { label: "Get a page", config: { resource: "page", operation: "get" } },
    { label: "Get many pages", config: { resource: "page", operation: "getAll" } },
    { label: "Update a page", config: { resource: "page", operation: "update" } },
    { label: "Delete a page", config: { resource: "page", operation: "delete" } },
    { label: "Create a user", config: { resource: "user", operation: "create" } },
    { label: "Get a user", config: { resource: "user", operation: "get" } },
    { label: "Get many users", config: { resource: "user", operation: "getAll" } },
    { label: "Update a user", config: { resource: "user", operation: "update" } },
    { label: "Delete a user", config: { resource: "user", operation: "delete" } },
    { label: "Create a category", config: { resource: "category", operation: "create" } },
    { label: "Get a category", config: { resource: "category", operation: "get" } },
    { label: "Get many categories", config: { resource: "category", operation: "getAll" } },
    { label: "Update a category", config: { resource: "category", operation: "update" } },
    { label: "Delete a category", config: { resource: "category", operation: "delete" } },
    { label: "Create a tag", config: { resource: "tag", operation: "create" } },
    { label: "Get a tag", config: { resource: "tag", operation: "get" } },
    { label: "Get many tags", config: { resource: "tag", operation: "getAll" } },
    { label: "Update a tag", config: { resource: "tag", operation: "update" } },
    { label: "Delete a tag", config: { resource: "tag", operation: "delete" } },
    { label: "Create a comment", config: { resource: "comment", operation: "create" } },
    { label: "Get a comment", config: { resource: "comment", operation: "get" } },
    { label: "Get many comments", config: { resource: "comment", operation: "getAll" } },
    { label: "Update a comment", config: { resource: "comment", operation: "update" } },
    { label: "Delete a comment", config: { resource: "comment", operation: "delete" } },
    { label: "Upload a media item", config: { resource: "media", operation: "create" } },
    { label: "Get a media item", config: { resource: "media", operation: "get" } },
    { label: "Get many media items", config: { resource: "media", operation: "getAll" } },
    { label: "Update a media item", config: { resource: "media", operation: "update" } },
    { label: "Delete a media item", config: { resource: "media", operation: "delete" } },
    { label: "Create a reusable block", config: { resource: "block", operation: "create" } },
    { label: "Get a reusable block", config: { resource: "block", operation: "get" } },
    { label: "Get many reusable blocks", config: { resource: "block", operation: "getAll" } },
    { label: "Update a reusable block", config: { resource: "block", operation: "update" } },
    { label: "Delete a reusable block", config: { resource: "block", operation: "delete" } },
    { label: "Get a revision", config: { resource: "postRevision", operation: "get" } },
    { label: "Get many revisions", config: { resource: "postRevision", operation: "getAll" } },
    { label: "Delete a revision", config: { resource: "postRevision", operation: "delete" } },
    { label: "Get an autosave", config: { resource: "autosave", operation: "get" } },
    { label: "Get many autosaves", config: { resource: "autosave", operation: "getAll" } },
    { label: "Create an autosave", config: { resource: "autosave", operation: "create" } },
    { label: "Create a menu", config: { resource: "menu", operation: "create" } },
    { label: "Get a menu", config: { resource: "menu", operation: "get" } },
    { label: "Get many menus", config: { resource: "menu", operation: "getAll" } },
    { label: "Update a menu", config: { resource: "menu", operation: "update" } },
    { label: "Delete a menu", config: { resource: "menu", operation: "delete" } },
    { label: "Create a menu item", config: { resource: "menuItem", operation: "create" } },
    { label: "Get a menu item", config: { resource: "menuItem", operation: "get" } },
    { label: "Get many menu items", config: { resource: "menuItem", operation: "getAll" } },
    { label: "Update a menu item", config: { resource: "menuItem", operation: "update" } },
    { label: "Delete a menu item", config: { resource: "menuItem", operation: "delete" } },
    { label: "Get a menu location", config: { resource: "menuLocation", operation: "get" } },
    {
      label: "Get many menu locations",
      config: { resource: "menuLocation", operation: "getAll" },
    },
    {
      label: "Create an application password",
      config: { resource: "applicationPassword", operation: "create" },
    },
    {
      label: "Get an application password",
      config: { resource: "applicationPassword", operation: "get" },
    },
    {
      label: "Get many application passwords",
      config: { resource: "applicationPassword", operation: "getAll" },
    },
    {
      label: "Update an application password",
      config: { resource: "applicationPassword", operation: "update" },
    },
    {
      label: "Delete an application password",
      config: { resource: "applicationPassword", operation: "delete" },
    },
    { label: "Get a theme", config: { resource: "theme", operation: "get" } },
    { label: "Get many themes", config: { resource: "theme", operation: "getAll" } },
    { label: "Install a plugin", config: { resource: "plugin", operation: "create" } },
    { label: "Get a plugin", config: { resource: "plugin", operation: "get" } },
    { label: "Get many plugins", config: { resource: "plugin", operation: "getAll" } },
    {
      label: "Activate or deactivate a plugin",
      config: { resource: "plugin", operation: "update" },
    },
    { label: "Delete a plugin", config: { resource: "plugin", operation: "delete" } },
    { label: "Get the settings", config: { resource: "settings", operation: "get" } },
    { label: "Update the settings", config: { resource: "settings", operation: "update" } },
    { label: "Search the site", config: { resource: "search", operation: "getAll" } },
    { label: "Get a taxonomy", config: { resource: "taxonomy", operation: "get" } },
    { label: "Get many taxonomies", config: { resource: "taxonomy", operation: "getAll" } },
    { label: "Get a post type", config: { resource: "postType", operation: "get" } },
    { label: "Get many post types", config: { resource: "postType", operation: "getAll" } },
    { label: "Get a post status", config: { resource: "postStatus", operation: "get" } },
    { label: "Get many post statuses", config: { resource: "postStatus", operation: "getAll" } },
  ],
  icon: "Globe02Icon",
  iconUrl: WORDPRESS_ICON,
  config: wordpressConfig,
  defaultConfig: {
    resource: "post",
    operation: "create",
    context: "view",
    pluginStatus: "active",
    pluginCreateStatus: "inactive",
    searchContext: "view",
    binaryPropertyName: "data",
    menuFields: {},
    menuItemFields: {},
    menuItemFilters: {},
    applicationPasswordFields: {},
    revisionParentType: "post",
    userFields: {},
    termFields: {},
    postFields: {},
    postFilters: {},
    pageFields: {},
    pageFilters: {},
    userFilters: {},
    termFilters: {},
    commentFields: {},
    commentFilters: {},
    mediaFields: {},
    mediaFilters: {},
    blockFields: {},
    blockFilters: {},
    revisionFilters: {},
    pluginFilters: {},
    settingsFields: {},
    searchFilters: {},
    force: false,
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [WORDPRESS_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "post")}: ${config.operation}`
      : undefined,
  async run({ config, credential, input, signal }) {
    const access = wordpressAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callWordPressList(
        access,
        request.call,
        config.returnAll ? null : config.limit,
        options,
        !request.unpaged,
      );
      return { port: "out", data: items };
    }

    const call = request.upload
      ? uploadCall(
          request.call,
          readBinary(input, request.upload.property),
          request.upload.fileName,
        )
      : request.call;
    const answer = await callWordPress(access, call, options);
    return { port: "out", data: unwrap(answer) };
  },
});
