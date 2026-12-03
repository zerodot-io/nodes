// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { BITLY_CREDENTIAL, bitlyAccess, callBitly } from "./api";
import { bitlyConfig } from "./config";
import { BITLY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "bitly.api",
  label: "Bitly",
  description:
    "Create and manage Bitly short links, list bitlinks by group, and view click summaries",
  category: "integration",
  app: "Bitly",
  actions: [
    { label: "Create a bitlink", config: { resource: "bitlink", operation: "create" } },
    { label: "Get a bitlink", config: { resource: "bitlink", operation: "get" } },
    { label: "Update a bitlink", config: { resource: "bitlink", operation: "update" } },
    { label: "List bitlinks by group", config: { resource: "bitlink", operation: "getMany" } },
    {
      label: "Get clicks summary for a bitlink",
      config: { resource: "bitlink", operation: "getClicksSummary" },
    },
  ],
  icon: "Link01Icon",
  iconUrl: BITLY_ICON,
  config: bitlyConfig,
  defaultConfig: {
    resource: "bitlink",
    operation: "create",
    archivedFilter: "off",
    unit: "day",
    units: -1,
    timeoutMs: 30_000,
  },
  credentialTypes: [BITLY_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "bitlink")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = bitlyAccess(credential);
    const request = buildRequest(config);
    const data = await callBitly(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
