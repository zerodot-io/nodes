// SPDX-License-Identifier: AGPL-3.0-only
import type { MauticRequest } from "./api";
import type { MauticConfig, Resource } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Mautic ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The response keys for a resource. Segments use list/lists. */
export function listKeys(resource: Resource): { singular: string; plural: string } {
  switch (resource) {
    case "contact":
      return { singular: "contact", plural: "contacts" };
    case "company":
      return { singular: "company", plural: "companies" };
    case "campaign":
      return { singular: "campaign", plural: "campaigns" };
    case "email":
      return { singular: "email", plural: "emails" };
    case "segment":
      return { singular: "list", plural: "lists" };
  }
}

function listQuery(
  config: MauticConfig,
  start: number,
  limit: number,
): Record<string, string | number> {
  const query: Record<string, string | number> = { start, limit };
  const search = optionalString(config.search);
  const orderBy = optionalString(config.orderBy);
  if (search !== undefined) query.search = search;
  if (orderBy !== undefined) query.orderBy = orderBy;
  if (config.orderByDir !== undefined) query.orderByDir = config.orderByDir;
  return query;
}

/** The Mautic API request for one non-paginated operation, without the network. */
export function buildRequest(config: MauticConfig): MauticRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "contact.get":
      return { method: "GET", path: `/contacts/${id(config.id, "id", op)}` };
    case "contact.create":
      return { method: "POST", path: "/contacts/new", body: { ...(config.fields ?? {}) } };
    case "contact.update":
      return {
        method: "PATCH",
        path: `/contacts/${id(config.id, "id", op)}/edit`,
        body: { ...(config.fields ?? {}) },
      };
    case "contact.delete":
      return { method: "DELETE", path: `/contacts/${id(config.id, "id", op)}/delete` };

    case "company.get":
      return { method: "GET", path: `/companies/${id(config.id, "id", op)}` };
    case "company.create":
      return { method: "POST", path: "/companies/new", body: { ...(config.fields ?? {}) } };
    case "company.update":
      return {
        method: "PATCH",
        path: `/companies/${id(config.id, "id", op)}/edit`,
        body: { ...(config.fields ?? {}) },
      };
    case "company.delete":
      return { method: "DELETE", path: `/companies/${id(config.id, "id", op)}/delete` };
    case "company.addContact":
      return {
        method: "POST",
        path: `/companies/${id(config.companyId, "companyId", op)}/contact/${id(config.contactId, "contactId", op)}/add`,
      };
    case "company.removeContact":
      return {
        method: "POST",
        path: `/companies/${id(config.companyId, "companyId", op)}/contact/${id(config.contactId, "contactId", op)}/remove`,
      };

    case "campaign.get":
      return { method: "GET", path: `/campaigns/${id(config.id, "id", op)}` };
    case "campaign.addContact":
      return {
        method: "POST",
        path: `/campaigns/${id(config.campaignId, "campaignId", op)}/contact/${id(config.contactId, "contactId", op)}/add`,
      };
    case "campaign.removeContact":
      return {
        method: "POST",
        path: `/campaigns/${id(config.campaignId, "campaignId", op)}/contact/${id(config.contactId, "contactId", op)}/remove`,
      };

    case "email.get":
      return { method: "GET", path: `/emails/${id(config.id, "id", op)}` };
    case "email.sendToContact": {
      const body: Record<string, unknown> = {};
      if (config.tokens !== undefined) body.tokens = config.tokens;
      return {
        method: "POST",
        path: `/emails/${id(config.emailId, "emailId", op)}/contact/${id(config.contactId, "contactId", op)}/send`,
        body,
      };
    }
    case "email.sendToSegment": {
      const body: Record<string, unknown> = {};
      if (config.listIds !== undefined) body.listIds = config.listIds;
      return {
        method: "POST",
        path: `/emails/${id(config.emailId, "emailId", op)}/send`,
        body,
      };
    }

    case "segment.get":
      return { method: "GET", path: `/segments/${id(config.id, "id", op)}` };
    case "segment.addContact":
      return {
        method: "POST",
        path: `/segments/${id(config.segmentId, "segmentId", op)}/contact/${id(config.contactId, "contactId", op)}/add`,
      };
    case "segment.removeContact":
      return {
        method: "POST",
        path: `/segments/${id(config.segmentId, "segmentId", op)}/contact/${id(config.contactId, "contactId", op)}/remove`,
      };
  }

  throw new Error(`Unknown Mautic operation "${op}"`);
}

/** The paginated list request for a getMany operation. */
export function buildListRequest(
  config: MauticConfig,
  start: number,
  limit: number,
): MauticRequest {
  const op = `${config.resource}.${config.operation}`;
  if (config.operation !== "getMany") {
    throw new Error(`Mautic ${op} is not a list operation`);
  }

  switch (config.resource) {
    case "contact":
      return { method: "GET", path: "/contacts", query: listQuery(config, start, limit) };
    case "company":
      return { method: "GET", path: "/companies", query: listQuery(config, start, limit) };
    case "campaign":
      return { method: "GET", path: "/campaigns", query: listQuery(config, start, limit) };
    case "email":
      return { method: "GET", path: "/emails", query: listQuery(config, start, limit) };
    case "segment":
      return { method: "GET", path: "/segments", query: listQuery(config, start, limit) };
  }
}
