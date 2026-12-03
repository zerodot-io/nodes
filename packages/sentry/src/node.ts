// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callSentry, callSentryList, SENTRY_TOKEN_CREDENTIAL, sentryAccess } from "./api";
import { sentryConfig } from "./config";
import { SENTRY_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "sentry.api",
  label: "Sentry",
  description: "Work with issues, projects, and organizations in Sentry",
  category: "integration",
  app: "Sentry",
  actions: [
    { label: "List organizations", config: { resource: "organization", operation: "list" } },
    { label: "Get an organization", config: { resource: "organization", operation: "get" } },
    { label: "List projects", config: { resource: "project", operation: "list" } },
    { label: "Get a project", config: { resource: "project", operation: "get" } },
    { label: "List issues", config: { resource: "issue", operation: "list" } },
    { label: "Get an issue", config: { resource: "issue", operation: "get" } },
    { label: "Update an issue", config: { resource: "issue", operation: "update" } },
    { label: "Delete an issue", config: { resource: "issue", operation: "delete" } },
  ],
  icon: "Bug01Icon",
  iconUrl: SENTRY_ICON,
  config: sentryConfig,
  defaultConfig: {
    resource: "issue",
    operation: "list",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [SENTRY_TOKEN_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "issue")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = sentryAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);
    if (request.list) {
      const items = await callSentryList(
        access,
        request,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }
    const data = await callSentry(access, request, options);
    return { port: "out", data: data ?? { success: true } };
  },
});
