// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import { DEFAULT_FIELDS, MODULE_OF, type ZohoCrmConfig } from "./config";

export type Built = {
  call: Call;
  list?: boolean;
};

const enc = encodeURIComponent;

const need = (value: unknown, label: string): string => {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`The field "${label}" is empty`);
  }
  return value.trim();
};

const recordOf = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
};

const listFields = (config: ZohoCrmConfig): string => {
  const value = typeof config.fields === "string" ? config.fields.trim() : "";
  return value || DEFAULT_FIELDS[config.resource];
};

/** The call for one operation. */
export function buildRequest(config: ZohoCrmConfig): Built {
  const module = MODULE_OF[config.resource];
  const { operation } = config;

  switch (operation) {
    case "get":
      return { call: { method: "GET", path: `/crm/v8/${module}/${enc(need(config.id, "id"))}` } };
    case "getAll":
      return {
        call: { method: "GET", path: `/crm/v8/${module}`, query: { fields: listFields(config) } },
        list: true,
      };
    case "create":
      return {
        call: {
          method: "POST",
          path: `/crm/v8/${module}`,
          body: { data: [recordOf(config.record)] },
        },
      };
    case "update":
      return {
        call: {
          method: "PUT",
          path: `/crm/v8/${module}/${enc(need(config.id, "id"))}`,
          body: { data: [recordOf(config.record)] },
        },
      };
    case "delete":
      return {
        call: {
          method: "DELETE",
          path: `/crm/v8/${module}`,
          query: { ids: need(config.ids, "ids") },
        },
      };
    case "search": {
      const searchBy = config.searchBy;
      const query: Record<string, string> = {};
      if (searchBy === "criteria") query.criteria = need(config.criteria, "criteria");
      else if (searchBy === "email") query.email = need(config.email, "email");
      else if (searchBy === "phone") query.phone = need(config.phone, "phone");
      else query.word = need(config.word, "word");
      return { call: { method: "GET", path: `/crm/v8/${module}/search`, query }, list: true };
    }
    default:
      throw new Error(`"${operation}" is not an operation of "${config.resource}"`);
  }
}
