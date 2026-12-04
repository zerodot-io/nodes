// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { CONVERTKIT_CREDENTIAL, callConvertkit, callConvertkitList, convertkitAccess } from "./api";
import { convertkitConfig } from "./config";
import { CONVERTKIT_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "convertkit.api",
  label: "ConvertKit",
  description: "Manage subscribers, tags, forms, and broadcasts in Kit",
  category: "integration",
  app: "ConvertKit",
  actions: [
    { label: "Get many subscribers", config: { resource: "subscriber", operation: "getAll" } },
    { label: "Get a subscriber", config: { resource: "subscriber", operation: "get" } },
    { label: "Create a subscriber", config: { resource: "subscriber", operation: "create" } },
    { label: "Update a subscriber", config: { resource: "subscriber", operation: "update" } },
    { label: "Get many tags", config: { resource: "tag", operation: "getAll" } },
    { label: "Create a tag", config: { resource: "tag", operation: "create" } },
    { label: "Tag a subscriber", config: { resource: "tag", operation: "tagSubscriber" } },
    { label: "Get many forms", config: { resource: "form", operation: "getAll" } },
    {
      label: "Add a subscriber to a form",
      config: { resource: "form", operation: "addSubscriber" },
    },
    { label: "Get many custom fields", config: { resource: "customField", operation: "getAll" } },
    { label: "Create a custom field", config: { resource: "customField", operation: "create" } },
    { label: "Get many broadcasts", config: { resource: "broadcast", operation: "getAll" } },
    { label: "Get a broadcast", config: { resource: "broadcast", operation: "get" } },
    { label: "Create a broadcast", config: { resource: "broadcast", operation: "create" } },
  ],
  icon: "Mail01Icon",
  iconUrl: CONVERTKIT_ICON,
  config: convertkitConfig,
  defaultConfig: {
    resource: "subscriber",
    operation: "getAll",
    subscriberFilters: {},
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [CONVERTKIT_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "subscriber")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = convertkitAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.itemsKey) {
      const items = await callConvertkitList(
        access,
        request.call,
        request.itemsKey,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callConvertkit(access, request.call, options);
    return { port: "out", data: Object.keys(data).length > 0 ? data : { success: true } };
  },
});
