// SPDX-License-Identifier: AGPL-3.0-only
import type { Call, ListOptions, Query } from "./api";
import type { StrapiConfig } from "./config";

export type StrapiRequest = {
  call: Call;
  /** A list: the node follows the pages. */
  list?: ListOptions;
  /** The answer has the result under this key. */
  pick?: "data" | "roles" | "role";
  /** A file for the upload. The node reads it. */
  file?: { source: "binary"; property: string } | { source: "url"; url: string };
};

export const csv = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Strapi ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be safe there: letters, digits, "_" and "-" only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(text)) {
    throw new Error(`Strapi ${operation}: "${name}" is not an ID`);
  }
  return text;
};

/** A numeric ID, for the routes of the upload plugin. They do not take a documentId. */
const numericId = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^\d+$/.test(text)) throw new Error(`Strapi ${operation}: "${name}" is not a numeric ID`);
  return text;
};

/** The same rule for an API ID, which must start with a letter or a digit. */
const apiId = (value: string | undefined, name: string, operation: string): string => {
  const text = id(value, name, operation);
  if (!/^[A-Za-z0-9]/.test(text))
    throw new Error(`Strapi ${operation}: "${name}" is not an API ID`);
  return text;
};

/** A JSON object from text. An empty text gives no object. */
export function jsonObject(
  value: string | undefined,
  name: string,
  operation: string,
): Record<string, unknown> | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`Strapi ${operation}: "${name}" is not valid JSON`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Strapi ${operation}: "${name}" must be a JSON object`);
  }
  return parsed as Record<string, unknown>;
}

/** An object without the keys that have no value. */
const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(body).filter(([, value]) => value !== undefined && value !== ""),
  );

/**
 * Flat query keys in the style of `qs`, which Strapi reads: an object adds `[key]`, an array
 * adds `[index]`. Example: `filters[title][$eq]`.
 */
export function flatten(prefix: string, value: unknown, out: Query = {}): Query {
  if (value === undefined || value === null) return out;
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      flatten(`${prefix}[${index}]`, entry, out);
    });
  } else if (typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) flatten(`${prefix}[${key}]`, entry, out);
  } else {
    out[prefix] = typeof value === "number" || typeof value === "boolean" ? value : String(value);
  }
  return out;
}

const indexed = (name: string, items: string[]): Query =>
  Object.fromEntries(items.map((item, index) => [`${name}[${index}]`, item]));

/** A filter key: `title`, or `title[$contains]`, or `author[name][$eq]`. */
const FILTER_KEY = /^[A-Za-z0-9_$-]+(\[[A-Za-z0-9_$-]+\])*$/;

/** The `populate` parameter: `*`, a list of names, or a JSON object. */
function populateOf(value: string | undefined, operation: string): Query {
  const text = value?.trim();
  if (!text) return {};
  if (text === "*") return { populate: "*" };
  if (text.startsWith("{")) return flatten("populate", jsonObject(text, "populate", operation));
  return indexed("populate", csv(text));
}

type QueryOptions = StrapiConfig["queryOptions"];
type ListOptionsConfig = StrapiConfig["listOptions"];

/** The parameters populate, fields, locale, and status. */
function queryOf(q: QueryOptions, operation: string): Query {
  return {
    ...populateOf(q.populate, operation),
    ...indexed("fields", csv(q.fields)),
    locale: q.locale?.trim(),
    status: q.status,
  };
}

/** The parameters filters and sort. */
function filtersOf(l: ListOptionsConfig, operation: string): Query {
  const query: Query = {};
  flatten("filters", jsonObject(l.filtersJson, "filtersJson", operation), query);
  for (const [key, value] of Object.entries(l.filterFields ?? {})) {
    const name = key.trim();
    if (name === "") continue;
    if (!FILTER_KEY.test(name)) throw new Error(`Strapi ${operation}: "${name}" is not a filter`);
    flatten(
      name.includes("[") ? `filters[${name.replace("[", "][")}` : `filters[${name}][$eq]`,
      value,
      query,
    );
  }
  return { ...query, ...indexed("sort", csv(l.sort)) };
}

/** The numeric ID of a role is a number in the body. */
const roleOf = (value: string | undefined): string | number | undefined => {
  const text = value?.trim();
  if (!text) return undefined;
  return /^\d+$/.test(text) ? Number(text) : text;
};

const listOf = (l: ListOptionsConfig, pick?: string): ListOptions => ({
  paging: l.paginationMode === "offset" ? "offset" : "page",
  start: l.start,
  pick,
});

/** The Strapi call for one operation, without the network. */
export function buildRequest(c: StrapiConfig): StrapiRequest {
  const op = `${c.resource}.${c.operation}`;
  const entryPath = () => `/${apiId(c.contentType, "contentType", op)}`;
  const entryDocPath = () => `${entryPath()}/${id(c.documentId, "documentId", op)}`;
  const singlePath = () => `/${apiId(c.singleType, "singleType", op)}`;
  const data = () => ({
    data: jsonObject(c.dataJson, "dataJson", op) ?? need(undefined, "dataJson", op),
  });

  switch (op) {
    // entry
    case "entry.create":
      return {
        pick: "data",
        call: {
          method: "POST",
          path: entryPath(),
          query: queryOf(c.queryOptions, op),
          body: data(),
        },
      };
    case "entry.get":
      return {
        pick: "data",
        call: { method: "GET", path: entryDocPath(), query: queryOf(c.queryOptions, op) },
      };
    case "entry.getAll":
      return {
        pick: "data",
        list: listOf(c.listOptions),
        call: {
          method: "GET",
          path: entryPath(),
          query: { ...queryOf(c.queryOptions, op), ...filtersOf(c.listOptions, op) },
        },
      };
    case "entry.update":
      return {
        pick: "data",
        call: {
          method: "PUT",
          path: entryDocPath(),
          query: queryOf(c.queryOptions, op),
          body: data(),
        },
      };
    case "entry.delete":
      return {
        pick: "data",
        call: { method: "DELETE", path: entryDocPath(), query: { locale: c.queryOptions.locale } },
      };

    // single type
    case "singleType.get":
      return {
        pick: "data",
        call: { method: "GET", path: singlePath(), query: queryOf(c.queryOptions, op) },
      };
    case "singleType.update":
      return {
        pick: "data",
        call: {
          method: "PUT",
          path: singlePath(),
          query: queryOf(c.queryOptions, op),
          body: data(),
        },
      };
    case "singleType.delete":
      return {
        pick: "data",
        call: { method: "DELETE", path: singlePath(), query: { locale: c.queryOptions.locale } },
      };

    // media
    case "media.getAll":
      // This route ignores pagination[...]. It reads the top-level start and limit.
      return {
        list: { paging: "top", start: c.listOptions.start },
        call: { method: "GET", path: "/upload/files", query: filtersOf(c.listOptions, op) },
      };
    case "media.get":
      return {
        call: { method: "GET", path: `/upload/files/${numericId(c.fileId, "fileId", op)}` },
      };
    case "media.update": {
      const info = compact({ ...c.fileInfo });
      if (Object.keys(info).length === 0) throw new Error(`Strapi ${op} needs "fileInfo"`);
      return {
        call: {
          method: "POST",
          path: "/upload",
          query: { id: numericId(c.fileId, "fileId", op) },
          form: { fields: { fileInfo: JSON.stringify(info) } },
        },
      };
    }
    case "media.delete":
      return {
        call: { method: "DELETE", path: `/upload/files/${numericId(c.fileId, "fileId", op)}` },
      };
    case "media.upload": {
      const link = compact({ ...c.uploadLink });
      if (link.ref || link.refId || link.field) {
        for (const name of ["ref", "refId", "field"]) need(link[name], name, op);
        numericId(String(link.refId), "refId", op);
      }
      const info = compact({ ...c.fileInfo });
      const fields: Record<string, string> = {
        ...Object.fromEntries(Object.entries(link).map(([key, value]) => [key, String(value)])),
        ...(Object.keys(info).length > 0 ? { fileInfo: JSON.stringify(info) } : {}),
      };
      const file =
        c.fileSource === "url"
          ? { source: "url" as const, url: need(c.fileUrl, "fileUrl", op).trim() }
          : {
              source: "binary" as const,
              property: need(c.binaryPropertyName, "binaryPropertyName", op).trim(),
            };
      return { file, call: { method: "POST", path: "/upload", form: { fields } } };
    }

    // user
    case "user.create": {
      const f = c.userFields;
      return {
        call: {
          method: "POST",
          path: "/users",
          body: compact({
            ...jsonObject(f.extraJson, "extraJson", op),
            username: need(f.username, "username", op).trim(),
            email: need(f.email, "email", op).trim(),
            password: need(f.password, "password", op),
            role: roleOf(f.role),
            confirmed: f.confirmed,
            blocked: f.blocked,
          }),
        },
      };
    }
    case "user.get":
      return {
        call: {
          method: "GET",
          path: `/users/${id(c.userId, "userId", op)}`,
          query: populateOf(c.userOptions.populate, op),
        },
      };
    case "user.getAll":
      return {
        list: { paging: "top", start: c.listOptions.start },
        call: {
          method: "GET",
          path: "/users",
          query: { ...populateOf(c.userOptions.populate, op), ...filtersOf(c.listOptions, op) },
        },
      };
    case "user.update": {
      const f = c.userFields;
      const body = compact({
        ...jsonObject(f.extraJson, "extraJson", op),
        username: f.username?.trim(),
        email: f.email?.trim(),
        password: f.password,
        role: roleOf(f.role),
        confirmed: f.confirmed,
        blocked: f.blocked,
      });
      if (Object.keys(body).length === 0) throw new Error(`Strapi ${op} needs a field to change`);
      return {
        call: { method: "PUT", path: `/users/${id(c.userId, "userId", op)}`, body },
      };
    }
    case "user.delete":
      return { call: { method: "DELETE", path: `/users/${id(c.userId, "userId", op)}` } };
    case "user.me":
      return {
        call: {
          method: "GET",
          path: "/users/me",
          query: populateOf(c.userOptions.populate, op),
          auth: "user",
          userJwt: c.userJwt?.trim() || undefined,
        },
      };
    case "user.count":
      return {
        call: { method: "GET", path: "/users/count", query: filtersOf(c.listOptions, op) },
      };

    // role
    case "role.getAll":
      return {
        pick: "roles",
        list: { paging: "none", pick: "roles" },
        call: { method: "GET", path: "/users-permissions/roles" },
      };
    case "role.get":
      return {
        pick: "role",
        call: { method: "GET", path: `/users-permissions/roles/${id(c.roleId, "roleId", op)}` },
      };

    // auth
    case "auth.login":
      return {
        call: {
          method: "POST",
          path: "/auth/local",
          auth: "none",
          body: {
            identifier: need(c.identifier, "identifier", op).trim(),
            password: need(c.password, "password", op),
          },
        },
      };
    case "auth.register":
      return {
        call: {
          method: "POST",
          path: "/auth/local/register",
          auth: "none",
          body: compact({
            ...jsonObject(c.registerExtraJson, "registerExtraJson", op),
            username: need(c.username, "username", op).trim(),
            email: need(c.email, "email", op).trim(),
            password: need(c.password, "password", op),
          }),
        },
      };
    case "auth.forgotPassword":
      return {
        call: {
          method: "POST",
          path: "/auth/forgot-password",
          auth: "none",
          body: { email: need(c.email, "email", op).trim() },
        },
      };
    case "auth.resetPassword":
      return {
        call: {
          method: "POST",
          path: "/auth/reset-password",
          auth: "none",
          body: {
            code: need(c.code, "code", op).trim(),
            password: need(c.password, "password", op),
            passwordConfirmation: need(c.passwordConfirmation, "passwordConfirmation", op),
          },
        },
      };
    case "auth.changePassword":
      return {
        call: {
          method: "POST",
          path: "/auth/change-password",
          auth: "user",
          userJwt: c.userJwt?.trim() || undefined,
          body: {
            currentPassword: need(c.currentPassword, "currentPassword", op),
            password: need(c.password, "password", op),
            passwordConfirmation: need(c.passwordConfirmation, "passwordConfirmation", op),
          },
        },
      };
    case "auth.sendEmailConfirmation":
      return {
        call: {
          method: "POST",
          path: "/auth/send-email-confirmation",
          auth: "none",
          body: { email: need(c.email, "email", op).trim() },
        },
      };
    default:
      throw new Error(`Strapi does not know the operation "${op}"`);
  }
}
