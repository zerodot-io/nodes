// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callStrava, STRAVA_CREDENTIAL, stravaAccess } from "./api";
import { stravaConfig } from "./config";
import { STRAVA_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "strava.api",
  label: "Strava",
  description: "Track activities, athletes, and clubs on Strava",
  category: "integration",
  app: "Strava",
  actions: [
    { label: "Get an activity", config: { resource: "activity", operation: "get" } },
    { label: "List activities", config: { resource: "activity", operation: "getAll" } },
    { label: "Create an activity", config: { resource: "activity", operation: "create" } },
    { label: "Get athlete profile", config: { resource: "athlete", operation: "get" } },
    { label: "Get a club", config: { resource: "club", operation: "get" } },
    { label: "List clubs", config: { resource: "club", operation: "getAll" } },
  ],
  icon: "Activity01Icon",
  iconUrl: STRAVA_ICON,
  config: stravaConfig,
  defaultConfig: {
    resource: "activity",
    operation: "getAll",
    page: 1,
    perPage: 30,
    timeoutMs: 30_000,
  },
  credentialTypes: [STRAVA_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "activity")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = stravaAccess(credential);
    const request = buildRequest(config);
    const data = await callStrava(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
