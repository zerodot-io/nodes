// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { type CallOptions, callGraph, graphToken, OUTLOOK_OAUTH2_CREDENTIAL } from "./api";
import { outlookConfig } from "./config";
import { OUTLOOK_ICON } from "./icon";
import { buildRequest, nextLinkOf, valueListOf } from "./request";

const LIST_OPERATIONS = new Set(["message.list", "folder.list"]);

async function listAll(
  token: string,
  initial: unknown,
  action: string,
  options: CallOptions,
): Promise<unknown> {
  const items = [...valueListOf(initial)];
  let next = nextLinkOf(initial);
  while (next) {
    const page = await callGraph(token, { method: "GET", path: next, action }, options);
    items.push(...valueListOf(page));
    next = nextLinkOf(page);
  }
  if (typeof initial === "object" && initial !== null) {
    const { ["@odata.nextLink"]: _next, ...rest } = initial as Record<string, unknown>;
    return { ...rest, value: items };
  }
  return { value: items };
}

export default defineNode({
  type: "microsoft_outlook.api",
  label: "Microsoft Outlook",
  description: "Send and manage email in Microsoft Outlook via Microsoft Graph",
  category: "integration",
  app: "Microsoft Outlook",
  actions: [
    { label: "List messages", config: { resource: "message", operation: "list" } },
    { label: "Get a message", config: { resource: "message", operation: "get" } },
    { label: "Send a message", config: { resource: "message", operation: "send" } },
    { label: "Reply to a message", config: { resource: "message", operation: "reply" } },
    { label: "Create a draft", config: { resource: "draft", operation: "create" } },
    { label: "Send a draft", config: { resource: "draft", operation: "send" } },
    { label: "List folders", config: { resource: "folder", operation: "list" } },
  ],
  icon: "Mail01Icon",
  iconUrl: OUTLOOK_ICON,
  config: outlookConfig,
  defaultConfig: {
    resource: "message",
    operation: "list",
    folderId: "Inbox",
    bodyType: "text",
    saveToSentItems: true,
    top: 10,
    returnAll: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [OUTLOOK_OAUTH2_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "message")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const options: CallOptions = { signal, timeoutMs: config.timeoutMs };
    const token = await graphToken(credential, options);
    const request = buildRequest(config);
    const data = await callGraph(token, request, options);
    const op = `${config.resource}.${config.operation}`;
    if (LIST_OPERATIONS.has(op) && config.returnAll) {
      return { port: "out", data: await listAll(token, data, request.action, options) };
    }
    return { port: "out", data: data ?? { success: true } };
  },
});
