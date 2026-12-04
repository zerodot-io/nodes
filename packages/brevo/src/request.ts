// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { BrevoConfig } from "./config";

export type BrevoRequest = {
  call: Call;
  /** A list: the node follows the pages. */
  list?: { key: string };
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Brevo ${operation} needs "${name}"`);
  }
  return value;
};

/** An object without keys that have no value. */
const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(body).filter(
      ([, value]) =>
        value !== undefined &&
        !(typeof value === "string" && value === "") &&
        !(Array.isArray(value) && value.length === 0) &&
        !(
          typeof value === "object" &&
          value !== null &&
          !Array.isArray(value) &&
          Object.keys(value).length === 0
        ),
    ),
  );

const recipientOf = (value: { email: string; name?: string } | undefined) => {
  if (!value?.email?.trim()) return undefined;
  return compact({ email: value.email.trim(), name: value.name?.trim() });
};

const recipientsOf = (values: Array<{ email: string; name?: string }> | undefined) => {
  const list = (values ?? [])
    .map((value) => recipientOf(value))
    .filter((value): value is Record<string, unknown> => value !== undefined);
  return list.length > 0 ? list : undefined;
};

const identifierPath = (identifier: string | undefined, operation: string): string => {
  const value = need(identifier, "identifier", operation).trim();
  return encodeURIComponent(value);
};

/** The Brevo call for one operation, without the network. */
export function buildRequest(c: BrevoConfig): BrevoRequest {
  const op = `${c.resource}.${c.operation}`;

  switch (op) {
    case "contact.create": {
      return {
        call: {
          method: "POST",
          path: "/contacts",
          body: compact({
            email: need(c.email, "email", op).trim(),
            attributes: Object.keys(c.attributes ?? {}).length > 0 ? c.attributes : undefined,
            listIds: c.listIds.length > 0 ? c.listIds : undefined,
            updateEnabled: c.updateEnabled || undefined,
            ext_id: c.extId?.trim() || undefined,
          }),
        },
      };
    }
    case "contact.get":
      return {
        call: {
          method: "GET",
          path: `/contacts/${identifierPath(c.identifier, op)}`,
          query: { identifierType: c.identifierType },
        },
      };
    case "contact.getMany": {
      const f = c.filters;
      return {
        list: { key: "contacts" },
        call: {
          method: "GET",
          path: "/contacts",
          query: {
            sort: f.sort,
            modifiedSince: f.modifiedSince?.trim() || undefined,
            createdSince: f.createdSince?.trim() || undefined,
            filter: f.filter?.trim() || undefined,
          },
        },
      };
    }
    case "contact.update":
      return {
        call: {
          method: "PUT",
          path: `/contacts/${identifierPath(c.identifier, op)}`,
          query: { identifierType: c.identifierType },
          body: compact({
            attributes: Object.keys(c.attributes ?? {}).length > 0 ? c.attributes : undefined,
            emailBlacklisted: c.emailBlacklisted,
            smsBlacklisted: c.smsBlacklisted,
            listIds: c.listIds.length > 0 ? c.listIds : undefined,
            unlinkListIds: c.unlinkListIds.length > 0 ? c.unlinkListIds : undefined,
          }),
        },
      };
    case "contact.delete":
      return {
        call: {
          method: "DELETE",
          path: `/contacts/${identifierPath(c.identifier, op)}`,
          query: { identifierType: c.identifierType },
        },
      };

    case "transactionalEmail.send": {
      const sender = recipientOf(c.sender);
      if (!sender) throw new Error(`Brevo ${op} needs "sender.email"`);
      const to = recipientsOf(c.to);
      if (!to) throw new Error(`Brevo ${op} needs at least one "to" recipient`);
      const body = compact({
        sender,
        to,
        subject: c.subject?.trim() || undefined,
        htmlContent: c.htmlContent,
        textContent: c.textContent,
        templateId: c.templateId,
        params: Object.keys(c.params ?? {}).length > 0 ? c.params : undefined,
        replyTo: recipientOf(c.replyTo),
        tags: c.tags.length > 0 ? c.tags : undefined,
      });
      if (!body.templateId && !body.subject) {
        throw new Error(`Brevo ${op} needs "subject" when there is no "templateId"`);
      }
      if (!body.templateId && !body.htmlContent && !body.textContent) {
        throw new Error(`Brevo ${op} needs "templateId", "htmlContent", or "textContent"`);
      }
      return { call: { method: "POST", path: "/smtp/email", body } };
    }
  }

  throw new Error(`Unknown Brevo operation "${op}"`);
}
