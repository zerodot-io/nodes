// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { BREVO_CREDENTIAL, brevoAccess, callBrevo, callBrevoList } from "./api";
import { brevoConfig } from "./config";
import { BREVO_ICON } from "./icon";
import { buildRequest } from "./request";

/** A 204 answer has no body. An empty answer says that the call worked. */
export function unwrap(answer: Record<string, unknown>): unknown {
  if (Object.keys(answer).length === 0) return { success: true };
  return answer;
}

export default defineNode({
  type: "brevo.api",
  label: "Brevo",
  description: "Manage contacts and send transactional emails in Brevo",
  category: "integration",
  app: "brevo",
  actions: [
    { label: "Create a contact", config: { resource: "contact", operation: "create" } },
    { label: "Get a contact", config: { resource: "contact", operation: "get" } },
    { label: "Get many contacts", config: { resource: "contact", operation: "getMany" } },
    { label: "Update a contact", config: { resource: "contact", operation: "update" } },
    { label: "Delete a contact", config: { resource: "contact", operation: "delete" } },
    {
      label: "Send a transactional email",
      config: { resource: "transactionalEmail", operation: "send" },
    },
  ],
  icon: "Mail01Icon",
  iconUrl: BREVO_ICON,
  config: brevoConfig,
  defaultConfig: {
    resource: "contact",
    operation: "create",
    identifierType: "email_id",
    attributes: {},
    listIds: [],
    unlinkListIds: [],
    updateEnabled: false,
    filters: {},
    sender: { email: "" },
    to: [],
    params: {},
    tags: [],
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [BREVO_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "contact")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = brevoAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);

    if (request.list) {
      const items = await callBrevoList(
        access,
        request.call,
        request.list.key,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }

    const answer = await callBrevo(access, request.call, options);
    return { port: "out", data: unwrap(answer) };
  },
});
