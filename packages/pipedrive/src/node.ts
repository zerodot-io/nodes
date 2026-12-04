// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callPipedrive, callPipedriveList, PIPEDRIVE_CREDENTIAL, pipedriveAccess } from "./api";
import { pipedriveConfig } from "./config";
import { PIPEDRIVE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "pipedrive.api",
  label: "Pipedrive",
  description: "Manage deals, persons, organizations, activities, notes, and leads in Pipedrive",
  category: "integration",
  app: "Pipedrive",
  actions: [
    { label: "Create a deal", config: { resource: "deal", operation: "create" } },
    { label: "Get a deal", config: { resource: "deal", operation: "get" } },
    { label: "List deals", config: { resource: "deal", operation: "getMany" } },
    { label: "Update a deal", config: { resource: "deal", operation: "update" } },
    { label: "Delete a deal", config: { resource: "deal", operation: "delete" } },
    { label: "Search deals", config: { resource: "deal", operation: "search" } },
    { label: "Create a person", config: { resource: "person", operation: "create" } },
    { label: "Get a person", config: { resource: "person", operation: "get" } },
    { label: "List persons", config: { resource: "person", operation: "getMany" } },
    { label: "Update a person", config: { resource: "person", operation: "update" } },
    { label: "Search persons", config: { resource: "person", operation: "search" } },
    {
      label: "Create an organization",
      config: { resource: "organization", operation: "create" },
    },
    { label: "Get an organization", config: { resource: "organization", operation: "get" } },
    { label: "List organizations", config: { resource: "organization", operation: "getMany" } },
    { label: "Create an activity", config: { resource: "activity", operation: "create" } },
    { label: "List activities", config: { resource: "activity", operation: "getMany" } },
    { label: "Create a note", config: { resource: "note", operation: "create" } },
    { label: "List notes", config: { resource: "note", operation: "getMany" } },
    { label: "Create a lead", config: { resource: "lead", operation: "create" } },
    { label: "Get a lead", config: { resource: "lead", operation: "get" } },
    { label: "List leads", config: { resource: "lead", operation: "getMany" } },
    { label: "Search leads", config: { resource: "lead", operation: "search" } },
  ],
  icon: "ChartIncreaseIcon",
  iconUrl: PIPEDRIVE_ICON,
  config: pipedriveConfig,
  defaultConfig: {
    resource: "deal",
    operation: "getMany",
    returnAll: false,
    limit: 100,
    timeoutMs: 30_000,
  },
  credentialTypes: [PIPEDRIVE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "deal")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = pipedriveAccess(credential);
    const request = buildRequest(config);
    const options = { signal, timeoutMs: config.timeoutMs };

    if (config.operation === "getMany") {
      const items = await callPipedriveList(
        access,
        request,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callPipedrive(access, request, options);
    return { port: "out", data: data ?? { success: true } };
  },
});
