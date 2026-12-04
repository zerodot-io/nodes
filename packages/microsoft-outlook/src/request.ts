// SPDX-License-Identifier: AGPL-3.0-only
import type { GraphRequest } from "./api";
import type { OutlookConfig } from "./config";

export type Recipient = { emailAddress: { address: string; name?: string } };

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Microsoft Outlook ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const pathId = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** Splits comma-separated recipients into Graph recipient objects. */
export function parseRecipients(value: string | undefined): Recipient[] {
  return (value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = /^(.*)<([^>]+)>$/.exec(part);
      if (match) {
        const name = match[1]?.trim().replace(/^"|"$/g, "");
        const address = match[2]?.trim() ?? "";
        return name ? { emailAddress: { name, address } } : { emailAddress: { address } };
      }
      return { emailAddress: { address: part } };
    });
}

const messageBody = (config: Pick<OutlookConfig, "bodyType" | "body">) => ({
  contentType: config.bodyType === "html" ? "HTML" : "Text",
  content: config.body ?? "",
});

function messagePayload(config: OutlookConfig): Record<string, unknown> {
  const toRecipients = parseRecipients(config.to);
  const ccRecipients = parseRecipients(config.cc);
  const bccRecipients = parseRecipients(config.bcc);
  return {
    subject: need(config.subject, "subject", `${config.resource}.${config.operation}`),
    body: messageBody(config),
    toRecipients,
    ...(ccRecipients.length > 0 ? { ccRecipients } : {}),
    ...(bccRecipients.length > 0 ? { bccRecipients } : {}),
  };
}

/** The Microsoft Graph request for one operation, without the network. */
export function buildRequest(config: OutlookConfig): GraphRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "message.list": {
      const folder = optionalString(config.folderId) ?? "Inbox";
      const query: Record<string, string | number | boolean | undefined> = {
        $top: config.top,
      };
      const filter = optionalString(config.filter);
      if (filter) query.$filter = filter;
      return {
        method: "GET",
        path: `/v1.0/me/mailFolders/${encodeURIComponent(folder)}/messages`,
        query,
        action: "list the messages",
      };
    }
    case "message.get":
      return {
        method: "GET",
        path: `/v1.0/me/messages/${pathId(config.messageId, "messageId", op)}`,
        headers: {
          Prefer: `outlook.body-content-type="${config.bodyType}"`,
        },
        action: "get the message",
      };
    case "message.send":
      return {
        method: "POST",
        path: "/v1.0/me/sendMail",
        body: {
          message: messagePayload(config),
          saveToSentItems: config.saveToSentItems,
        },
        action: "send the message",
      };
    case "message.reply": {
      const comment = optionalString(config.comment);
      return {
        method: "POST",
        path: `/v1.0/me/messages/${pathId(config.messageId, "messageId", op)}/reply`,
        body: comment !== undefined ? { comment } : {},
        action: "reply to the message",
      };
    }
    case "draft.create":
      return {
        method: "POST",
        path: "/v1.0/me/messages",
        body: messagePayload(config),
        action: "create the draft",
      };
    case "draft.send":
      return {
        method: "POST",
        path: `/v1.0/me/messages/${pathId(config.messageId, "messageId", op)}/send`,
        action: "send the draft",
      };
    case "folder.list":
      return {
        method: "GET",
        path: "/v1.0/me/mailFolders",
        query: {
          includeHiddenFolders: "true",
          $top: config.top,
        },
        action: "list the folders",
      };
  }

  throw new Error(`Unknown Microsoft Outlook operation "${op}"`);
}

export const nextLinkOf = (answer: unknown): string | undefined => {
  if (typeof answer !== "object" || answer === null) return undefined;
  const value = (answer as Record<string, unknown>)["@odata.nextLink"];
  return typeof value === "string" && value !== "" ? value : undefined;
};

export const valueListOf = (answer: unknown): unknown[] => {
  if (typeof answer !== "object" || answer === null) return [];
  const value = (answer as Record<string, unknown>).value;
  return Array.isArray(value) ? value : [];
};
