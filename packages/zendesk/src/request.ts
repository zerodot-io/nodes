// SPDX-License-Identifier: AGPL-3.0-only
import type { ZendeskRequest } from "./api";
import type { ZendeskConfig } from "./config";

const need = (value: string | number | undefined, name: string, operation: string): string => {
  if (typeof value === "number") return String(value);
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Zendesk ${operation} needs "${name}"`);
  return trimmed;
};

const needId = (value: number | undefined, name: string, operation: string): number => {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error(`Zendesk ${operation} needs "${name}"`);
  }
  return value;
};

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const plural = (resource: ZendeskConfig["resource"]): string => {
  if (resource === "organization") return "organizations";
  return `${resource}s`;
};

const singular = (resource: ZendeskConfig["resource"]): string => resource;

/** The response key containing records for a resource operation. */
export function responseKey(config: Pick<ZendeskConfig, "resource" | "operation">): string {
  if (config.operation === "list") return plural(config.resource);
  if (config.operation === "search") return "results";
  return singular(config.resource);
}

/**
 * The key of the array in a search answer. The unified search uses `results`. The user and
 * organization search endpoints use `users` and `organizations`.
 */
export function searchAnswerKey(resource: ZendeskConfig["resource"]): string {
  if (resource === "user") return "users";
  if (resource === "organization") return "organizations";
  return "results";
}

/** Unwraps a single-record envelope when present. */
export function unwrapRecord(answer: Record<string, unknown> | null, key: string): unknown {
  if (answer === null) return { success: true };
  if (key in answer) return answer[key];
  return answer;
}

function ticketBody(config: ZendeskConfig, operation: string): Record<string, unknown> {
  const ticket: Record<string, unknown> = {};
  const subject = optionalString(config.subject);
  const commentBody = optionalString(config.commentBody);
  const priority = config.priority;
  const ticketType = config.ticketType;
  const status = config.status;

  if (subject !== undefined) ticket.subject = subject;
  if (commentBody !== undefined) ticket.comment = { body: commentBody };
  if (priority !== undefined) ticket.priority = priority;
  if (ticketType !== undefined) ticket.type = ticketType;
  if (status !== undefined) ticket.status = status;
  if (config.requesterId !== undefined) ticket.requester_id = config.requesterId;
  if (config.assigneeId !== undefined) ticket.assignee_id = config.assigneeId;
  if (config.tags !== undefined) ticket.tags = config.tags;
  if (config.customFields !== undefined) {
    ticket.custom_fields = config.customFields.map((field) => ({
      id: field.id,
      value: field.value,
    }));
  }

  if (operation === "ticket.create") {
    need(subject, "subject", operation);
    need(commentBody, "commentBody", operation);
  }

  return { ticket };
}

function userBody(config: ZendeskConfig, operation: string): Record<string, unknown> {
  const user: Record<string, unknown> = {};
  const name = optionalString(config.name);
  const email = optionalString(config.email);
  const phone = optionalString(config.phone);

  if (name !== undefined) user.name = name;
  if (email !== undefined) user.email = email;
  if (config.role !== undefined) user.role = config.role;
  if (config.verified !== undefined) user.verified = config.verified;
  if (config.organizationId !== undefined) user.organization_id = config.organizationId;
  if (phone !== undefined) user.phone = phone;

  if (operation === "user.create") {
    need(name, "name", operation);
  }

  return { user };
}

function organizationBody(config: ZendeskConfig, operation: string): Record<string, unknown> {
  const organization: Record<string, unknown> = {};
  const name = optionalString(config.name);
  const details = optionalString(config.details);
  const notes = optionalString(config.notes);

  if (name !== undefined) organization.name = name;
  if (config.domainNames !== undefined) organization.domain_names = config.domainNames;
  if (details !== undefined) organization.details = details;
  if (notes !== undefined) organization.notes = notes;

  if (operation === "organization.create") {
    need(name, "name", operation);
  }

  return { organization };
}

function bodyOf(config: ZendeskConfig, operation: string): Record<string, unknown> {
  if (config.resource === "ticket") return ticketBody(config, operation);
  if (config.resource === "user") return userBody(config, operation);
  return organizationBody(config, operation);
}

/** The Zendesk API request for one non-paginated operation, without the network. */
export function buildRequest(config: ZendeskConfig): ZendeskRequest {
  const op = `${config.resource}.${config.operation}`;
  const pluralKey = plural(config.resource);

  switch (op) {
    case "ticket.create":
    case "user.create":
    case "organization.create":
      return {
        method: "POST",
        path: `/api/v2/${pluralKey}.json`,
        body: bodyOf(config, op),
      };
    case "ticket.get":
    case "user.get":
    case "organization.get":
      return {
        method: "GET",
        path: `/api/v2/${pluralKey}/${needId(config.id, "id", op)}.json`,
      };
    case "ticket.update":
    case "user.update":
    case "organization.update":
      return {
        method: "PUT",
        path: `/api/v2/${pluralKey}/${needId(config.id, "id", op)}.json`,
        body: bodyOf(config, op),
      };
    case "ticket.list":
    case "user.list":
    case "organization.list":
      return {
        method: "GET",
        path: `/api/v2/${pluralKey}.json`,
      };
    case "ticket.search": {
      const query = need(config.query, "query", op);
      const normalized = /\btype:ticket\b/i.test(query) ? query : `type:ticket ${query}`;
      return {
        method: "GET",
        path: "/api/v2/search.json",
        query: { query: normalized },
      };
    }
    case "user.search":
      return {
        method: "GET",
        path: "/api/v2/users/search.json",
        query: { query: need(config.query, "query", op) },
      };
    case "organization.search":
      return {
        method: "GET",
        path: "/api/v2/organizations/search.json",
        query: { name: need(config.query, "query", op) },
      };
  }

  throw new Error(`Unknown Zendesk operation "${op}"`);
}
