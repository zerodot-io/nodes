// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callMatrix, MATRIX_CREDENTIAL, matrixAccess } from "./api";
import { matrixConfig } from "./config";
import { MATRIX_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "matrix.api",
  label: "Matrix",
  description: "Send messages and manage rooms in Matrix",
  category: "integration",
  app: "Matrix",
  actions: [
    { label: "Send a message", config: { resource: "message", operation: "send" } },
    { label: "Send a room event", config: { resource: "event", operation: "send" } },
    { label: "Get room state", config: { resource: "room", operation: "getState" } },
    { label: "Join a room", config: { resource: "room", operation: "join" } },
    { label: "Leave a room", config: { resource: "room", operation: "leave" } },
    { label: "List joined rooms", config: { resource: "room", operation: "listJoined" } },
  ],
  icon: "Message01Icon",
  iconUrl: MATRIX_ICON,
  config: matrixConfig,
  defaultConfig: {
    resource: "message",
    operation: "send",
    msgtype: "m.text",
    timeoutMs: 30_000,
  },
  credentialTypes: [MATRIX_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "message")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = matrixAccess(credential);
    const request = buildRequest(config);
    const data = await callMatrix(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
