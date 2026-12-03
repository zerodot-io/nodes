// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { HOME_ASSISTANT_CREDENTIAL, callHomeAssistant, homeAssistantAccess } from "./api";
import { homeAssistantConfig } from "./config";
import { HOME_ASSISTANT_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "home_assistant.api",
  label: "Home Assistant",
  description: "Get states, call services, fire events, and render templates in Home Assistant",
  category: "integration",
  app: "Home Assistant",
  actions: [
    { label: "Get a state", config: { resource: "state", operation: "get" } },
    { label: "Get many states", config: { resource: "state", operation: "getMany" } },
    { label: "Call a service", config: { resource: "service", operation: "call" } },
    { label: "Get many services", config: { resource: "service", operation: "getMany" } },
    { label: "Fire an event", config: { resource: "event", operation: "fire" } },
    { label: "Render a template", config: { resource: "template", operation: "render" } },
  ],
  icon: "Home01Icon",
  iconUrl: HOME_ASSISTANT_ICON,
  config: homeAssistantConfig,
  defaultConfig: {
    resource: "state",
    operation: "getMany",
    timeoutMs: 30_000,
  },
  credentialTypes: [HOME_ASSISTANT_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "state")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = homeAssistantAccess(credential);
    const request = buildRequest(config);
    const data = await callHomeAssistant(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
