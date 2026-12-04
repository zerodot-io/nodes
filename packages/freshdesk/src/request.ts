// SPDX-License-Identifier: AGPL-3.0-only
import { type Call, type ListCall, MAX_PAGES } from "./api";
import type { FreshdeskConfig } from "./config";

export type BuiltRequest = {
  call: Call;
  list?: {
    limit: number | null;
    maxPages: number;
  };
};

const isSet = (value: unknown): boolean => value !== undefined && value !== null && value !== "";

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const customFieldsOf = (value: unknown): Record<string, unknown> | undefined => {
  const record = asRecord(value);
  const entries = Object.entries(record).filter(([, v]) => v !== undefined);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

const setIf = (target: Record<string, unknown>, key: string, value: unknown) => {
  if (isSet(value)) target[key] = value;
};

const needId = (value: unknown, label: string): number => {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  throw new Error(`The field "${label}" is required`);
};

const listCall = (
  path: string,
  config: FreshdeskConfig,
  query: Record<string, unknown> = {},
): BuiltRequest => ({
  call: {
    method: "GET",
    path,
    query: {
      page: config.page,
      per_page: config.perPage,
      ...query,
    },
  } as ListCall,
  list: {
    limit: config.returnAll ? null : config.limit,
    maxPages: MAX_PAGES,
  },
});

function buildTicket(config: FreshdeskConfig): BuiltRequest {
  const { operation } = config;
  switch (operation) {
    case "create": {
      const body: Record<string, unknown> = {
        subject: String(config.subject ?? "").trim(),
      };
      if (config.email?.trim()) body.email = config.email.trim();
      if (config.requesterId !== undefined) body.requester_id = config.requesterId;
      setIf(body, "description", config.description);
      if (config.status !== undefined) body.status = config.status;
      if (config.priority !== undefined) body.priority = config.priority;
      if (config.source !== undefined) body.source = config.source;
      if (config.companyIdForTicket !== undefined) body.company_id = config.companyIdForTicket;
      const customFields = customFieldsOf(config.ticketCustomFields);
      if (customFields) body.custom_fields = customFields;
      return { call: { method: "POST", path: "/tickets", body } };
    }
    case "get":
      return { call: { method: "GET", path: `/tickets/${needId(config.ticketId, "ticketId")}` } };
    case "list": {
      const query: Record<string, unknown> = {};
      if (config.includeDescription) query.include = "description";
      return listCall("/tickets", config, query);
    }
    case "update": {
      const body: Record<string, unknown> = {};
      setIf(body, "subject", config.subject?.trim() ? config.subject.trim() : undefined);
      setIf(body, "description", config.description);
      if (config.email?.trim()) body.email = config.email.trim();
      if (config.requesterId !== undefined) body.requester_id = config.requesterId;
      if (config.status !== undefined) body.status = config.status;
      if (config.priority !== undefined) body.priority = config.priority;
      if (config.source !== undefined) body.source = config.source;
      if (config.companyIdForTicket !== undefined) body.company_id = config.companyIdForTicket;
      const customFields = customFieldsOf(config.ticketCustomFields);
      if (customFields) body.custom_fields = customFields;
      return {
        call: { method: "PUT", path: `/tickets/${needId(config.ticketId, "ticketId")}`, body },
      };
    }
    default:
      throw new Error(`"${operation}" is not a ticket operation`);
  }
}

function buildContact(config: FreshdeskConfig): BuiltRequest {
  const { operation } = config;
  switch (operation) {
    case "create": {
      const body: Record<string, unknown> = { name: String(config.name ?? "").trim() };
      if (config.email?.trim()) body.email = config.email.trim();
      setIf(body, "phone", config.phone);
      setIf(body, "mobile", config.mobile);
      setIf(body, "job_title", config.jobTitle);
      if (config.contactCompanyId !== undefined) body.company_id = config.contactCompanyId;
      const customFields = customFieldsOf(config.contactCustomFields);
      if (customFields) body.custom_fields = customFields;
      return { call: { method: "POST", path: "/contacts", body } };
    }
    case "get":
      return {
        call: { method: "GET", path: `/contacts/${needId(config.contactId, "contactId")}` },
      };
    case "list":
      return listCall("/contacts", config);
    case "update": {
      const body: Record<string, unknown> = {};
      if (config.name?.trim()) body.name = config.name.trim();
      if (config.email?.trim()) body.email = config.email.trim();
      setIf(body, "phone", config.phone);
      setIf(body, "mobile", config.mobile);
      setIf(body, "job_title", config.jobTitle);
      if (config.contactCompanyId !== undefined) body.company_id = config.contactCompanyId;
      const customFields = customFieldsOf(config.contactCustomFields);
      if (customFields) body.custom_fields = customFields;
      return {
        call: { method: "PUT", path: `/contacts/${needId(config.contactId, "contactId")}`, body },
      };
    }
    default:
      throw new Error(`"${operation}" is not a contact operation`);
  }
}

function buildCompany(config: FreshdeskConfig): BuiltRequest {
  const { operation } = config;
  switch (operation) {
    case "create": {
      const body: Record<string, unknown> = { name: String(config.name ?? "").trim() };
      if (Array.isArray(config.domains) && config.domains.length > 0) body.domains = config.domains;
      setIf(body, "description", config.companyDescription);
      setIf(body, "note", config.note);
      const customFields = customFieldsOf(config.companyCustomFields);
      if (customFields) body.custom_fields = customFields;
      return { call: { method: "POST", path: "/companies", body } };
    }
    case "get":
      return {
        call: { method: "GET", path: `/companies/${needId(config.companyId, "companyId")}` },
      };
    case "list":
      return listCall("/companies", config);
    case "update": {
      const body: Record<string, unknown> = {};
      if (config.name?.trim()) body.name = config.name.trim();
      if (Array.isArray(config.domains) && config.domains.length > 0) body.domains = config.domains;
      setIf(body, "description", config.companyDescription);
      setIf(body, "note", config.note);
      const customFields = customFieldsOf(config.companyCustomFields);
      if (customFields) body.custom_fields = customFields;
      return {
        call: { method: "PUT", path: `/companies/${needId(config.companyId, "companyId")}`, body },
      };
    }
    default:
      throw new Error(`"${operation}" is not a company operation`);
  }
}

/** The Freshdesk API request for one operation. */
export function buildRequest(config: FreshdeskConfig): BuiltRequest {
  switch (config.resource) {
    case "ticket":
      return buildTicket(config);
    case "contact":
      return buildContact(config);
    case "company":
      return buildCompany(config);
    default:
      throw new Error(`Unknown resource "${String(config.resource)}"`);
  }
}
