// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { ConvertkitConfig } from "./config";

export type ConvertkitRequest = {
  call: Call;
  /** A list: the items are in this key of each page. */
  itemsKey?: string;
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Kit ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be letters, digits, `_`, or `-` only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(text)) {
    throw new Error(`Kit ${operation}: "${name}" is not a valid ID`);
  }
  return text;
};

const emailOf = (value: string | undefined, operation: string): string => {
  const text = need(value, "email", operation).trim();
  if (!/^[^\s@]+@[^\s@]+$/.test(text)) {
    throw new Error(`Kit ${operation}: "email" is not an email address`);
  }
  return text;
};

const clean = (body: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(body).filter(([, value]) => value !== undefined && value !== ""),
  );

const fieldsOf = (fields: Record<string, unknown> | undefined) => {
  if (!fields) return undefined;
  const entries = Object.entries(fields);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

/** The Kit call for one operation, without the network. */
export function buildRequest(c: ConvertkitConfig): ConvertkitRequest {
  const op = `${c.resource}.${c.operation}`;
  switch (op) {
    case "subscriber.getAll": {
      const f = c.subscriberFilters;
      return {
        itemsKey: "subscribers",
        call: {
          method: "GET",
          path: "/v4/subscribers",
          query: {
            email_address: f.emailAddress?.trim(),
            status: f.state,
          },
        },
      };
    }
    case "subscriber.get":
      return {
        call: {
          method: "GET",
          path: `/v4/subscribers/${id(c.subscriberId, "subscriberId", op)}`,
        },
      };
    case "subscriber.create":
      return {
        call: {
          method: "POST",
          path: "/v4/subscribers",
          body: clean({
            email_address: emailOf(c.email, op),
            first_name: c.firstName?.trim() || undefined,
            fields: fieldsOf(c.fields),
          }),
        },
      };
    case "subscriber.update":
      return {
        call: {
          method: "PUT",
          path: `/v4/subscribers/${id(c.subscriberId, "subscriberId", op)}`,
          body: clean({
            email_address: c.email?.trim() || undefined,
            first_name: c.firstName?.trim() || undefined,
            state: c.subscriberState,
            fields: fieldsOf(c.fields),
          }),
        },
      };
    case "tag.getAll":
      return { itemsKey: "tags", call: { method: "GET", path: "/v4/tags" } };
    case "tag.create":
      return {
        call: {
          method: "POST",
          path: "/v4/tags",
          body: { name: need(c.name?.trim(), "name", op) },
        },
      };
    case "tag.tagSubscriber":
      return {
        call: {
          method: "POST",
          path: `/v4/tags/${id(c.tagId, "tagId", op)}/subscribers`,
          body: clean({
            email_address: emailOf(c.email, op),
            first_name: c.firstName?.trim() || undefined,
            fields: fieldsOf(c.fields),
          }),
        },
      };
    case "form.getAll":
      return { itemsKey: "forms", call: { method: "GET", path: "/v4/forms" } };
    case "form.addSubscriber":
      return {
        call: {
          method: "POST",
          path: `/v4/forms/${id(c.formId, "formId", op)}/subscribers`,
          body: clean({
            email_address: emailOf(c.email, op),
            first_name: c.firstName?.trim() || undefined,
            fields: fieldsOf(c.fields),
          }),
        },
      };
    case "customField.getAll":
      return {
        itemsKey: "custom_fields",
        call: { method: "GET", path: "/v4/custom_fields" },
      };
    case "customField.create":
      return {
        call: {
          method: "POST",
          path: "/v4/custom_fields",
          body: clean({
            label: c.label?.trim() || need(c.name?.trim(), "name", op),
            key: c.key?.trim() || undefined,
          }),
        },
      };
    case "broadcast.getAll":
      return { itemsKey: "broadcasts", call: { method: "GET", path: "/v4/broadcasts" } };
    case "broadcast.get":
      return {
        call: {
          method: "GET",
          path: `/v4/broadcasts/${id(c.broadcastId, "broadcastId", op)}`,
        },
      };
    case "broadcast.create":
      return {
        call: {
          method: "POST",
          path: "/v4/broadcasts",
          body: clean({
            subject: c.subject?.trim() || undefined,
            content: c.content || undefined,
            description: c.description?.trim() || undefined,
            email_address: c.emailAddress?.trim() || undefined,
            email_template_id: c.emailTemplateId?.trim() || undefined,
            public: c.public,
            published_at: c.publishedAt?.trim() || undefined,
            send_at: c.sendAt?.trim() || undefined,
            preview_text: c.previewText?.trim() || undefined,
          }),
        },
      };
    default:
      throw new Error(`Kit does not know the operation "${op}"`);
  }
}
