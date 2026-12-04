// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callElasticsearch, ELASTICSEARCH_CREDENTIAL, elasticsearchAccess } from "./api";
import { elasticsearchConfig } from "./config";
import { ELASTICSEARCH_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "elasticsearch.api",
  label: "Elasticsearch",
  description: "Index, search, and manage documents in Elasticsearch",
  category: "integration",
  app: "Elasticsearch",
  actions: [
    { label: "Index a document", config: { resource: "document", operation: "indexDocument" } },
    { label: "Get a document", config: { resource: "document", operation: "get" } },
    { label: "Search documents", config: { resource: "document", operation: "search" } },
    { label: "Update a document", config: { resource: "document", operation: "update" } },
    { label: "Delete a document", config: { resource: "document", operation: "delete" } },
    { label: "Create an index", config: { resource: "index", operation: "create" } },
  ],
  icon: "Database01Icon",
  iconUrl: ELASTICSEARCH_ICON,
  config: elasticsearchConfig,
  defaultConfig: {
    resource: "document",
    operation: "search",
    timeoutMs: 30_000,
  },
  credentialTypes: [ELASTICSEARCH_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "document")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = elasticsearchAccess(credential);
    const request = buildRequest(config);
    const data = await callElasticsearch(access, request, {
      signal,
      timeoutMs: config.timeoutMs,
    });
    return { port: "out", data: data ?? { success: true } };
  },
});
