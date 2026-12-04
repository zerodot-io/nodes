// SPDX-License-Identifier: AGPL-3.0-only
import type { SendGridRequest } from "./api";
import type { SendGridConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`SendGrid ${operation} needs "${name}"`);
  return trimmed;
};

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const splitList = (value: string | undefined): string[] =>
  (value ?? "")
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);

const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

function buildMailSend(config: SendGridConfig, op: string): SendGridRequest {
  const fromEmail = need(config.fromEmail, "fromEmail", op);
  const to = splitList(config.to);
  if (to.length === 0) throw new Error(`SendGrid ${op} needs "to"`);

  const from: Record<string, unknown> = { email: fromEmail };
  const fromName = optionalString(config.fromName);
  if (fromName) from.name = fromName;

  const personalization: Record<string, unknown> = {
    to: to.map((email) => ({ email })),
  };
  const subject = optionalString(config.subject);
  if (subject) personalization.subject = subject;
  if (config.dynamicTemplateData && Object.keys(config.dynamicTemplateData).length > 0) {
    personalization.dynamic_template_data = config.dynamicTemplateData;
  }

  const body: Record<string, unknown> = {
    personalizations: [personalization],
    from,
  };

  if (subject) body.subject = subject;

  const templateId = optionalString(config.templateId);
  if (templateId) body.template_id = templateId;

  const content: Array<Record<string, unknown>> = [];
  const text = optionalString(config.text);
  const html = optionalString(config.html);
  if (text) content.push({ type: "text/plain", value: text });
  if (html) content.push({ type: "text/html", value: html });
  if (content.length > 0) body.content = content;

  if (!templateId && content.length === 0) {
    throw new Error(`SendGrid ${op} needs "text", "html", or "templateId"`);
  }
  if (!templateId && !subject) {
    throw new Error(`SendGrid ${op} needs "subject" unless a template provides it`);
  }

  const replyToEmail = optionalString(config.replyToEmail);
  if (replyToEmail) body.reply_to = { email: replyToEmail };

  if (config.categories?.length) {
    body.categories = config.categories.map((entry) => entry.trim()).filter(Boolean);
  }

  if (config.sandboxMode) {
    body.mail_settings = { sandbox_mode: { enable: true } };
  }

  return {
    method: "POST",
    path: "/v3/mail/send",
    body,
  };
}

/** The SendGrid API request for one operation, without the network. */
export function buildRequest(config: SendGridConfig): SendGridRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "mail.send":
      return buildMailSend(config, op);

    case "contact.upsert": {
      const contacts = config.contacts ?? [];
      if (contacts.length === 0) throw new Error(`SendGrid ${op} needs "contacts"`);
      const body: Record<string, unknown> = { contacts };
      const listIds = config.listIds?.map((entry) => entry.trim()).filter(Boolean);
      if (listIds?.length) body.list_ids = listIds;
      return { method: "PUT", path: "/v3/marketing/contacts", body };
    }

    case "contact.search":
      return {
        method: "POST",
        path: "/v3/marketing/contacts/search",
        body: { query: need(config.query, "query", op) },
      };

    case "contact.getByEmails": {
      const emails = splitList(config.emails);
      if (emails.length === 0) throw new Error(`SendGrid ${op} needs "emails"`);
      return {
        method: "POST",
        path: "/v3/marketing/contacts/search/emails",
        body: { emails },
      };
    }

    case "contact.delete": {
      if (config.deleteAllContacts) {
        return {
          method: "DELETE",
          path: "/v3/marketing/contacts",
          query: { delete_all_contacts: "true" },
        };
      }
      const ids = splitList(config.ids);
      if (ids.length === 0) {
        throw new Error(`SendGrid ${op} needs "ids" or "deleteAllContacts"`);
      }
      return {
        method: "DELETE",
        path: "/v3/marketing/contacts",
        query: { ids: ids.join(",") },
      };
    }

    case "list.getAll": {
      const query: Record<string, string | number | boolean | undefined> = {};
      if (config.pageSize !== undefined) query.page_size = config.pageSize;
      const pageToken = optionalString(config.pageToken);
      if (pageToken) query.page_token = pageToken;
      return { method: "GET", path: "/v3/marketing/lists", query };
    }

    case "list.create":
      return {
        method: "POST",
        path: "/v3/marketing/lists",
        body: { name: need(config.name, "name", op) },
      };

    case "list.delete": {
      const query: Record<string, string | number | boolean | undefined> = {
        delete_contacts: config.deleteContacts ? "true" : "false",
      };
      return {
        method: "DELETE",
        path: `/v3/marketing/lists/${id(config.listId, "listId", op)}`,
        query,
      };
    }

    case "template.getAll": {
      const query: Record<string, string | number | boolean | undefined> = {
        page_size: config.pageSize ?? 50,
      };
      if (config.generations) query.generations = config.generations;
      const pageToken = optionalString(config.pageToken);
      if (pageToken) query.page_token = pageToken;
      return { method: "GET", path: "/v3/templates", query };
    }

    case "template.get":
      return {
        method: "GET",
        path: `/v3/templates/${id(config.templateId, "templateId", op)}`,
      };

    case "template.create":
      return {
        method: "POST",
        path: "/v3/templates",
        body: {
          name: need(config.name, "name", op),
          generation: need(config.generations, "generations", op),
        },
      };

    case "stat.getGlobal": {
      const query: Record<string, string | number | boolean | undefined> = {
        start_date: need(config.startDate, "startDate", op),
      };
      const endDate = optionalString(config.endDate);
      if (endDate) query.end_date = endDate;
      if (config.aggregatedBy) query.aggregated_by = config.aggregatedBy;
      return { method: "GET", path: "/v3/stats", query };
    }
  }

  throw new Error(`Unknown SendGrid operation "${op}"`);
}
