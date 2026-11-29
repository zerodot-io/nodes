// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  callHootsuite,
  callHootsuiteList,
  HOOTSUITE_CREDENTIAL,
  hootsuiteAccess,
  unwrap,
} from "./api";
import { hootsuiteConfig } from "./config";
import { HOOTSUITE_ICON } from "./icon";
import { uploadMedia } from "./media";
import { buildRequest, messageBody } from "./request";

export default defineNode({
  type: "hootsuite.api",
  label: "Hootsuite",
  description: "Schedule posts, upload media, and manage teams and members in Hootsuite",
  category: "integration",
  app: "Hootsuite",
  actions: [
    { label: "Schedule a message", config: { resource: "message", operation: "schedule" } },
    { label: "Get a message", config: { resource: "message", operation: "get" } },
    { label: "Get many messages", config: { resource: "message", operation: "getAll" } },
    { label: "Delete a message", config: { resource: "message", operation: "delete" } },
    { label: "Approve a message", config: { resource: "message", operation: "approve" } },
    { label: "Reject a message", config: { resource: "message", operation: "reject" } },
    {
      label: "Get the review history of a message",
      config: { resource: "message", operation: "getHistory" },
    },
    { label: "Upload media", config: { resource: "media", operation: "upload" } },
    { label: "Get the status of media", config: { resource: "media", operation: "get" } },
    {
      label: "Get many social profiles",
      config: { resource: "socialProfile", operation: "getAll" },
    },
    { label: "Get the signed-in member", config: { resource: "me", operation: "get" } },
    {
      label: "Get many teams of an organization",
      config: { resource: "team", operation: "getAll" },
    },
  ],
  icon: "Share2Icon",
  iconUrl: HOOTSUITE_ICON,
  config: hootsuiteConfig,
  defaultConfig: {
    resource: "message",
    operation: "getAll",
    returnAll: false,
    limit: 50,
    waitUntilReady: true,
    pollIntervalMs: 2000,
    readyTimeoutSeconds: 120,
    active: true,
    timeoutMs: 30_000,
  },
  credentialTypes: [HOOTSUITE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "message")}: ${config.operation}`
      : undefined,
  async run({ config, credential, input, signal }) {
    const access = hootsuiteAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const upload = {
      waitUntilReady: config.waitUntilReady,
      pollIntervalMs: config.pollIntervalMs,
      readyTimeoutSeconds: config.readyTimeoutSeconds,
    };

    if (config.resource === "media" && config.operation === "upload") {
      const media = await uploadMedia(
        access,
        input,
        { ...upload, property: config.binaryPropertyName || "data", mimeType: config.mimeType },
        options,
      );
      return { port: "out", data: media };
    }

    if (config.resource === "message" && config.operation === "schedule") {
      // Upload the binary data of the input first, and attach it to the message.
      const uploaded: string[] = [];
      if (config.binaryPropertyName) {
        const media = await uploadMedia(
          access,
          input,
          { ...upload, waitUntilReady: true, property: config.binaryPropertyName },
          options,
        );
        uploaded.push(media.id);
      }
      const body = messageBody(config, uploaded);
      const answer = await callHootsuite(
        access,
        { method: "POST", path: "/v1/messages", body },
        options,
      );
      return { port: "out", data: unwrap(answer) };
    }

    const request = buildRequest(config);
    if (request.list) {
      const items = await callHootsuiteList(
        access,
        request,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: items };
    }
    return { port: "out", data: unwrap(await callHootsuite(access, request, options)) };
  },
});
