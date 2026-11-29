// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, readBinary } from "@zerodot/node-sdk";
import {
  type Call,
  type CallOptions,
  CONTENTFUL_DELIVERY_CREDENTIAL,
  CONTENTFUL_MANAGEMENT_CREDENTIAL,
  type ContentfulAccess,
  callContentful,
  callContentfulList,
  callSync,
  contentfulAccess,
} from "./api";
import { contentfulConfig } from "./config";
import { CONTENTFUL_ICON } from "./icon";
import { buildRequest, VERSION_HEADER } from "./request";

/** An empty answer (HTTP 204) says that the call worked. */
export function unwrap(answer: Record<string, unknown>): unknown {
  return Object.keys(answer).length === 0 ? { success: true } : answer;
}

/** The current version of an item. The Management API wants it in a header of a change. */
export async function currentVersion(
  access: ContentfulAccess,
  path: string,
  options: CallOptions,
): Promise<number> {
  const item = await callContentful(access, { method: "GET", path }, options);
  const version = (item.sys as { version?: unknown } | undefined)?.version;
  if (typeof version !== "number")
    throw new Error("Contentful did not give the version of the item");
  return version;
}

const action = (label: string, source: string, resource: string, operation: string) => ({
  label,
  config: { source, resource, operation },
});

export default defineNode({
  type: "contentful.api",
  label: "Contentful",
  description:
    "Read and manage content in Contentful with the Delivery, Preview, and Management APIs",
  category: "integration",
  app: "Contentful",
  actions: [
    action("Get an entry", "delivery", "entry", "get"),
    action("Get many entries", "delivery", "entry", "getAll"),
    action("Get an asset", "delivery", "asset", "get"),
    action("Get many assets", "delivery", "asset", "getAll"),
    action("Get a content type", "delivery", "contentType", "get"),
    action("Get many content types", "delivery", "contentType", "getAll"),
    action("Get many locales", "delivery", "locale", "getAll"),
    action("Get a space", "delivery", "space", "get"),
    action("Get a tag", "delivery", "tag", "get"),
    action("Get many tags", "delivery", "tag", "getAll"),
    action("Sync content, first time", "delivery", "sync", "initial"),
    action("Sync content, next time", "delivery", "sync", "next"),
    action("Get a draft entry", "preview", "entry", "get"),
    action("Get many draft entries", "preview", "entry", "getAll"),
    action("Create an entry", "management", "entry", "create"),
    action("Get an entry (management)", "management", "entry", "get"),
    action("Get many entries (management)", "management", "entry", "getAll"),
    action("Update an entry", "management", "entry", "update"),
    action("Delete an entry", "management", "entry", "delete"),
    action("Publish an entry", "management", "entry", "publish"),
    action("Unpublish an entry", "management", "entry", "unpublish"),
    action("Archive an entry", "management", "entry", "archive"),
    action("Unarchive an entry", "management", "entry", "unarchive"),
    action("Create an asset", "management", "asset", "create"),
    action("Get an asset (management)", "management", "asset", "get"),
    action("Get many assets (management)", "management", "asset", "getAll"),
    action("Update an asset", "management", "asset", "update"),
    action("Delete an asset", "management", "asset", "delete"),
    action("Process the file of an asset", "management", "asset", "process"),
    action("Publish an asset", "management", "asset", "publish"),
    action("Unpublish an asset", "management", "asset", "unpublish"),
    action("Archive an asset", "management", "asset", "archive"),
    action("Unarchive an asset", "management", "asset", "unarchive"),
    action("Upload a file", "management", "upload", "create"),
    action("Create a content type", "management", "contentType", "create"),
    action("Get a content type (management)", "management", "contentType", "get"),
    action("Get many content types (management)", "management", "contentType", "getAll"),
    action("Update a content type", "management", "contentType", "update"),
    action("Delete a content type", "management", "contentType", "delete"),
    action("Activate a content type", "management", "contentType", "activate"),
    action("Deactivate a content type", "management", "contentType", "deactivate"),
    action("Create an environment", "management", "environment", "create"),
    action("Get an environment", "management", "environment", "get"),
    action("Get many environments", "management", "environment", "getAll"),
    action("Delete an environment", "management", "environment", "delete"),
    action("Create a locale", "management", "locale", "create"),
    action("Get a locale", "management", "locale", "get"),
    action("Get many locales (management)", "management", "locale", "getAll"),
    action("Update a locale", "management", "locale", "update"),
    action("Delete a locale", "management", "locale", "delete"),
    action("Create a tag", "management", "tag", "create"),
    action("Get a tag (management)", "management", "tag", "get"),
    action("Get many tags (management)", "management", "tag", "getAll"),
    action("Update a tag", "management", "tag", "update"),
    action("Delete a tag", "management", "tag", "delete"),
    action("Create a webhook", "management", "webhook", "create"),
    action("Get a webhook", "management", "webhook", "get"),
    action("Get many webhooks", "management", "webhook", "getAll"),
    action("Update a webhook", "management", "webhook", "update"),
    action("Delete a webhook", "management", "webhook", "delete"),
    action("Get a space (management)", "management", "space", "get"),
    action("Get many spaces", "management", "space", "getAll"),
  ],
  icon: "Database01Icon",
  iconUrl: CONTENTFUL_ICON,
  config: contentfulConfig,
  defaultConfig: {
    source: "delivery",
    resource: "entry",
    operation: "getAll",
    spaceId: "",
    environmentId: "master",
    entryFilters: {},
    assetFilters: {},
    listFilters: {},
    assetFields: {},
    localeFields: {},
    webhookFields: {},
    binaryPropertyName: "data",
    tagVisibility: "private",
    syncType: "all",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [CONTENTFUL_DELIVERY_CREDENTIAL, CONTENTFUL_MANAGEMENT_CREDENTIAL],
  // The API field says which credential type the user picks.
  credentialRules: {
    [CONTENTFUL_DELIVERY_CREDENTIAL]: { showWhen: { source: ["delivery", "preview"] } },
    [CONTENTFUL_MANAGEMENT_CREDENTIAL]: { showWhen: { source: ["management"] } },
  },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.source ?? "delivery")}: ${String(config.resource ?? "entry")}: ${config.operation}`
      : undefined,
  async run({ config, input, credential, signal }) {
    const access = contentfulAccess(credential, config.source);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest({
      ...config,
      spaceId: config.spaceId?.trim() || access.spaceId,
    });

    if (request.list) {
      const items = await callContentfulList(
        access,
        request.call,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    if (request.sync) {
      return { port: "out", data: await callSync(access, request.call, options) };
    }

    let call: Call = request.call;
    if (request.upload) {
      const file = readBinary(input, request.upload.property);
      call = { ...call, bytes: Buffer.from(file.data, "base64") };
    }
    if (request.versionPath) {
      const version = await currentVersion(access, request.versionPath, options);
      call = { ...call, headers: { ...call.headers, [VERSION_HEADER]: String(version) } };
    }

    const answer = await callContentful(access, call, options);
    return { port: "out", data: unwrap(answer) };
  },
});
