// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callMeilisearch, MEILISEARCH_CREDENTIAL, meilisearchAccess } from "./api";
import { meilisearchConfig } from "./config";
import { MEILISEARCH_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "meilisearch.api",
  label: "Meilisearch",
  description: "Search and manage documents in Meilisearch",
  category: "integration",
  app: "Meilisearch",
  actions: [
    { label: "Search documents", config: { resource: "documents", operation: "search" } },
    {
      label: "Add or replace documents",
      config: { resource: "documents", operation: "addOrReplaceDocuments" },
    },
    {
      label: "Add or update documents",
      config: { resource: "documents", operation: "addOrUpdateDocuments" },
    },
    { label: "Get document", config: { resource: "documents", operation: "getDocument" } },
    { label: "Delete document", config: { resource: "documents", operation: "deleteDocument" } },
    { label: "Create index", config: { resource: "indexes", operation: "createIndex" } },
    { label: "Get task", config: { resource: "tasks", operation: "getTask" } },
  ],
  icon: "Search01Icon",
  iconUrl: MEILISEARCH_ICON,
  config: meilisearchConfig,
  defaultConfig: {
    resource: "documents",
    operation: "search",
    timeoutMs: 30_000,
  },
  credentialTypes: [MEILISEARCH_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "documents")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = meilisearchAccess(credential);
    const request = buildRequest(config);
    const data = await callMeilisearch(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
