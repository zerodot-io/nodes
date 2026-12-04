// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callGraph, callGraphList, graphToken, TEAMS_OAUTH2_CREDENTIAL } from "./api";
import { teamsConfig } from "./config";
import { TEAMS_ICON } from "./icon";
import { buildRequest, isListOperation } from "./request";

export default defineNode({
  type: "microsoft_teams.api",
  label: "Microsoft Teams",
  description: "Send and read messages in Microsoft Teams via Microsoft Graph",
  category: "integration",
  app: "Microsoft Teams",
  actions: [
    { label: "List joined teams", config: { resource: "team", operation: "listJoined" } },
    { label: "List channels", config: { resource: "channel", operation: "list" } },
    { label: "Get a channel", config: { resource: "channel", operation: "get" } },
    {
      label: "Send a channel message",
      config: { resource: "channelMessage", operation: "send" },
    },
    {
      label: "Reply to a channel message",
      config: { resource: "channelMessage", operation: "reply" },
    },
    {
      label: "List channel messages",
      config: { resource: "channelMessage", operation: "list" },
    },
    { label: "List chats", config: { resource: "chat", operation: "list" } },
    { label: "Send a chat message", config: { resource: "chatMessage", operation: "send" } },
    { label: "List chat messages", config: { resource: "chatMessage", operation: "list" } },
  ],
  icon: "Message01Icon",
  iconUrl: TEAMS_ICON,
  config: teamsConfig,
  defaultConfig: {
    resource: "channelMessage",
    operation: "send",
    contentType: "html",
    returnAll: false,
    top: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [TEAMS_OAUTH2_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "channelMessage")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const options = { signal, timeoutMs: config.timeoutMs };
    const token = await graphToken(credential, options);
    const request = buildRequest(config);

    if (isListOperation(config)) {
      const items = await callGraphList(
        token,
        request,
        config.returnAll ? null : config.top,
        options,
      );
      return { port: "out", data: items };
    }

    const data = await callGraph(token, request, options);
    return { port: "out", data: data ?? { success: true } };
  },
});
