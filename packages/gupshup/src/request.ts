// SPDX-License-Identifier: AGPL-3.0-only
import { GUPSHUP_API, type GupshupAccess, type GupshupRequest } from "./api";
import type { GupshupConfig } from "./config";

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = text(value);
  if (!trimmed) throw new Error(`Gupshup ${operation} needs "${name}"`);
  return trimmed;
};

/** Parse a JSON string and return it normalized as a JSON string. */
function jsonString(value: string | undefined, name: string, operation: string): string {
  const raw = need(value, name, operation);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Gupshup ${operation}: "${name}" must be valid JSON`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Gupshup ${operation}: "${name}" must be a JSON object`);
  }
  return JSON.stringify(parsed);
}

/** The Gupshup API request for one operation, without the network. */
export function buildRequest(config: GupshupConfig, access: GupshupAccess): GupshupRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "message.sendSession": {
      const source = need(text(config.source) ?? access.sourcePhone, "source", op);
      const destination = need(config.destination, "destination", op);
      const srcName = need(text(config.srcName) ?? access.appName, "srcName", op);
      const message =
        config.sessionMessageType === "json"
          ? jsonString(config.messageJson, "messageJson", op)
          : JSON.stringify({ type: "text", text: need(config.text, "text", op) });
      return {
        method: "POST",
        url: `${GUPSHUP_API}/wa/api/v1/msg`,
        args: {
          channel: "whatsapp",
          source,
          destination,
          "src.name": srcName,
          message,
        },
      };
    }

    case "message.sendTemplate": {
      const source = need(text(config.source) ?? access.sourcePhone, "source", op);
      const destination = need(config.destination, "destination", op);
      const srcName = need(text(config.srcName) ?? access.appName, "srcName", op);
      const template = jsonString(config.template, "template", op);
      return {
        method: "POST",
        url: `${GUPSHUP_API}/wa/api/v1/template/msg`,
        args: {
          channel: "whatsapp",
          source,
          destination,
          "src.name": srcName,
          template,
        },
      };
    }

    case "template.list": {
      const appId = need(text(config.appId) ?? access.appId, "appId", op);
      return {
        method: "GET",
        url: `${GUPSHUP_API}/wa/app/${encodeURIComponent(appId)}/template`,
      };
    }
  }

  throw new Error(`Unknown Gupshup operation "${op}"`);
}
