// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, readBinary } from "@zerodot/node-sdk";
import {
  callWhatsApp,
  uploadForm,
  WHATSAPP_CREDENTIAL,
  type WhatsAppAccess,
  whatsappAccess,
} from "./api";
import { whatsappConfig } from "./config";
import { WHATSAPP_ICON } from "./icon";
import { getPhoneNumbers, getTemplates } from "./loaders";
import { buildMediaUpload, buildRequest, type UploadedMedia } from "./request";
import { buildSendAndWait, waitDeadline, waitFormOf } from "./wait";

/** The file of the input, as a form. The name is the name of the binary data, or `fileName`. */
function fileOf(input: unknown, property: string, fileName: string | undefined) {
  const file = readBinary(input, property.trim());
  const name = fileName || file.fileName;
  if (!name) throw new Error("No file name is given for the upload");
  return { file, name };
}

export default defineNode({
  type: "whatsapp.api",
  label: "WhatsApp Business Cloud",
  description:
    "Send WhatsApp messages and templates, wait for an answer, and upload, get, or delete media with the WhatsApp Business Cloud API",
  category: "integration",
  app: "WhatsApp",
  // The names of the actions of the WhatsApp node.
  actions: [
    { label: "Send message", config: { resource: "message", operation: "send" } },
    {
      label: "Send message and wait for response",
      config: { resource: "message", operation: "sendAndWait" },
    },
    { label: "Send template", config: { resource: "message", operation: "sendTemplate" } },
    { label: "Upload media", config: { resource: "media", operation: "mediaUpload" } },
    { label: "Download media", config: { resource: "media", operation: "mediaUrlGet" } },
    { label: "Delete media", config: { resource: "media", operation: "mediaDelete" } },
  ],
  icon: "WhatsappIcon",
  iconUrl: WHATSAPP_ICON,
  config: whatsappConfig,
  defaultConfig: {
    resource: "message",
    operation: "sendTemplate",
    apiVersion: "v23.0",
    messageType: "text",
    mediaPath: "useMediaLink",
    mediaPropertyName: "data",
    responseType: "approval",
    additionalFields: {},
    timeoutMs: 30_000,
  },
  credentialTypes: [WHATSAPP_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "message")}: ${config.operation}`
      : undefined,
  loadOptions: { getPhoneNumbers, getTemplates },
  waitForm: waitFormOf,
  async run({ config: c, input, credential, signal, resumeUrl }) {
    const access: WhatsAppAccess = whatsappAccess(credential);
    const options = {
      signal,
      timeoutMs: c.timeoutMs,
      version: c.apiVersion,
      messageType: c.operation === "send" ? c.messageType : undefined,
    };

    if (c.operation === "sendAndWait") {
      if (!resumeUrl) {
        throw new Error("This worker cannot ask for an answer. Set ZERODOT_BASE_URL on the worker");
      }
      await callWhatsApp(access, buildSendAndWait(c, resumeUrl), options);
      // The run stops here. A person answers, or the time is over. Then this is the output.
      return { port: "out", data: { data: { timedOut: true } }, waitUntil: waitDeadline(c) };
    }

    if (c.operation === "mediaUpload") {
      const { file, name } = fileOf(input, c.mediaPropertyName, c.additionalFields.mediaFileName);
      return {
        port: "out",
        data: await callWhatsApp(access, buildMediaUpload(c), options, uploadForm(file, name)),
      };
    }

    let uploaded: UploadedMedia | undefined;
    if (c.operation === "send" && c.mediaPath === "useBinaryData" && c.messageType !== "text") {
      const { file, name } = fileOf(input, c.mediaPropertyName, undefined);
      const answer = await callWhatsApp(
        access,
        buildMediaUpload(c),
        options,
        uploadForm(file, name),
      );
      if (typeof answer.id !== "string") throw new Error("WhatsApp did not give a media ID");
      uploaded = { id: answer.id, fileName: name };
    }
    return { port: "out", data: await callWhatsApp(access, buildRequest(c, uploaded), options) };
  },
});
