// SPDX-License-Identifier: AGPL-3.0-only
import type { IntercomRequest } from "./api";
import type { IntercomConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Intercom ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

function parseJsonObject(
  value: string | undefined,
  name: string,
  operation: string,
): Record<string, unknown> | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`Intercom ${operation} needs "${name}" to be valid JSON`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Intercom ${operation} needs "${name}" to be a JSON object`);
  }
  return parsed as Record<string, unknown>;
}

function withPayload(
  body: Record<string, unknown>,
  payload: string | undefined,
  operation: string,
): Record<string, unknown> {
  const extra = parseJsonObject(payload, "payload", operation);
  return extra ? { ...body, ...extra } : body;
}

function pagination(config: IntercomConfig): Record<string, unknown> | undefined {
  const value: Record<string, unknown> = {};
  if (config.perPage !== undefined) value.per_page = config.perPage;
  const startingAfter = optionalString(config.startingAfter);
  if (startingAfter !== undefined) value.starting_after = startingAfter;
  return Object.keys(value).length > 0 ? value : undefined;
}

/** The Intercom API request for one operation, without the network. */
export function buildRequest(config: IntercomConfig): IntercomRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "contact.create": {
      const body: Record<string, unknown> = {};
      const email = optionalString(config.email);
      const externalId = optionalString(config.externalId);
      const phone = optionalString(config.phone);
      const name = optionalString(config.name);
      if (config.role !== undefined) body.role = config.role;
      if (email !== undefined) body.email = email;
      if (externalId !== undefined) body.external_id = externalId;
      if (phone !== undefined) body.phone = phone;
      if (name !== undefined) body.name = name;
      const customAttributes = parseJsonObject(config.customAttributes, "customAttributes", op);
      if (customAttributes !== undefined) body.custom_attributes = customAttributes;
      return { method: "POST", path: "/contacts", body: withPayload(body, config.payload, op) };
    }
    case "contact.get":
      return { method: "GET", path: `/contacts/${id(config.id, "id", op)}` };
    case "contact.update": {
      const body: Record<string, unknown> = {};
      const email = optionalString(config.email);
      const externalId = optionalString(config.externalId);
      const phone = optionalString(config.phone);
      const name = optionalString(config.name);
      if (config.role !== undefined) body.role = config.role;
      if (email !== undefined) body.email = email;
      if (externalId !== undefined) body.external_id = externalId;
      if (phone !== undefined) body.phone = phone;
      if (name !== undefined) body.name = name;
      const customAttributes = parseJsonObject(config.customAttributes, "customAttributes", op);
      if (customAttributes !== undefined) body.custom_attributes = customAttributes;
      return {
        method: "PUT",
        path: `/contacts/${id(config.id, "id", op)}`,
        body: withPayload(body, config.payload, op),
      };
    }
    case "contact.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.perPage !== undefined) query.per_page = config.perPage;
      const startingAfter = optionalString(config.startingAfter);
      if (startingAfter !== undefined) query.starting_after = startingAfter;
      return {
        method: "GET",
        path: "/contacts",
        ...(Object.keys(query).length > 0 ? { query } : {}),
      };
    }
    case "contact.search": {
      const query = parseJsonObject(config.query, "query", op);
      if (!query) throw new Error(`Intercom ${op} needs "query"`);
      const body: Record<string, unknown> = { query };
      const page = pagination(config);
      if (page !== undefined) body.pagination = page;
      return {
        method: "POST",
        path: "/contacts/search",
        body: withPayload(body, config.payload, op),
      };
    }
    case "conversation.create": {
      const body: Record<string, unknown> = {
        from: {
          type: need(config.fromType, "fromType", op),
          id: need(config.fromId, "fromId", op),
        },
        body: need(config.body, "body", op),
      };
      return {
        method: "POST",
        path: "/conversations",
        body: withPayload(body, config.payload, op),
      };
    }
    case "conversation.get":
      return { method: "GET", path: `/conversations/${id(config.id, "id", op)}` };
    case "conversation.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.perPage !== undefined) query.per_page = config.perPage;
      const startingAfter = optionalString(config.startingAfter);
      if (startingAfter !== undefined) query.starting_after = startingAfter;
      return {
        method: "GET",
        path: "/conversations",
        ...(Object.keys(query).length > 0 ? { query } : {}),
      };
    }
    case "conversation.search": {
      const query = parseJsonObject(config.query, "query", op);
      if (!query) throw new Error(`Intercom ${op} needs "query"`);
      const body: Record<string, unknown> = { query };
      const page = pagination(config);
      if (page !== undefined) body.pagination = page;
      return {
        method: "POST",
        path: "/conversations/search",
        body: withPayload(body, config.payload, op),
      };
    }
    case "conversation.reply": {
      const messageType = need(config.messageType, "messageType", op);
      const body: Record<string, unknown> = {
        message_type: messageType,
        type: config.adminId?.trim() ? "admin" : "user",
        body: need(config.body, "body", op),
      };
      const adminId = optionalString(config.adminId);
      const intercomUserId = optionalString(config.intercomUserId);
      if (adminId !== undefined) body.admin_id = adminId;
      if (intercomUserId !== undefined) body.intercom_user_id = intercomUserId;
      return {
        method: "POST",
        path: `/conversations/${id(config.id, "id", op)}/reply`,
        body: withPayload(body, config.payload, op),
      };
    }
    case "note.create": {
      const body: Record<string, unknown> = {
        body: need(config.body, "body", op),
      };
      const adminId = optionalString(config.adminId);
      if (adminId !== undefined) body.admin_id = adminId;
      return {
        method: "POST",
        path: `/contacts/${id(config.contactId, "contactId", op)}/notes`,
        body: withPayload(body, config.payload, op),
      };
    }
    case "note.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.perPage !== undefined) query.per_page = config.perPage;
      const startingAfter = optionalString(config.startingAfter);
      if (startingAfter !== undefined) query.starting_after = startingAfter;
      return {
        method: "GET",
        path: `/contacts/${id(config.contactId, "contactId", op)}/notes`,
        ...(Object.keys(query).length > 0 ? { query } : {}),
      };
    }
  }

  throw new Error(`Unknown Intercom operation "${op}"`);
}
