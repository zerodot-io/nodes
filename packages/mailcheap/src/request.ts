// SPDX-License-Identifier: AGPL-3.0-only
import { readBinary } from "@zerodot/node-sdk";
import type { Call, ListSpec } from "./api";
import type { MailcheapConfig } from "./config";

export type MailcheapRequest = {
  call: Call;
  /** A list: where the items are, and how the pages work. */
  list?: ListSpec;
};

/** Comma separated text as a list. Empty items go away. */
export const listOf = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`MailCheap ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation).trim());

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** A body without the fields that are undefined. */
const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

/** A JSON value from text, for a field with a JSON type. */
function json(value: string | undefined, name: string, kind: "object" | "array") {
  if (!value?.trim()) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`"${name}" must be JSON`);
  }
  const ok = kind === "array" ? Array.isArray(parsed) : isObject(parsed);
  if (!ok) throw new Error(`"${name}" must be a JSON ${kind}`);
  return parsed;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const conditionsOf = (c: MailcheapConfig, operation: string): unknown[] => {
  const conditions = json(need(c.conditions, "conditions", operation), "conditions", "array");
  if (!Array.isArray(conditions) || conditions.length === 0) {
    throw new Error(`MailCheap ${operation} needs at least one condition`);
  }
  return conditions;
};

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/** The MailCheap call for one operation, without the network. `input` has the binary files. */
export function buildRequest(c: MailcheapConfig, input: unknown = null): MailcheapRequest {
  const op = `${c.resource}.${c.operation}`;
  const nl = text(c.newsletter);

  switch (op) {
    // campaign
    case "campaign.create":
    case "campaign.update": {
      const f = c.additionalFields;
      const content = c.content?.trim() ? c.content : undefined;
      const create = c.operation === "create";
      return {
        call: {
          method: create ? "POST" : "PATCH",
          path: create ? "/campaigns" : `/campaigns/${id(c.campaignId, "campaignId", op)}`,
          body: compact({
            newsletter: create ? nl : undefined,
            subject: c.subject,
            previewText: f.previewText,
            // The format only matters with content.
            format: content ? c.format : undefined,
            content,
            archiveSlug: create ? text(f.archiveSlug) : undefined,
            segment: text(f.segmentId),
            publishTo: f.publishTo,
            author: text(f.authorId),
            revision: create ? undefined : f.revision,
          }),
        },
      };
    }
    case "campaign.get":
      return { call: { method: "GET", path: `/campaigns/${id(c.campaignId, "campaignId", op)}` } };
    case "campaign.getAll":
      return {
        call: {
          method: "GET",
          path: "/campaigns",
          query: { newsletter: nl, status: c.campaignStatus },
        },
        list: { itemsKey: "campaigns", mode: "limit", pageMax: 200 },
      };
    case "campaign.delete":
      return {
        call: { method: "DELETE", path: `/campaigns/${id(c.campaignId, "campaignId", op)}` },
      };
    case "campaign.duplicate":
    case "campaign.unschedule":
    case "campaign.pause":
    case "campaign.resume":
      return {
        call: {
          method: "POST",
          path: `/campaigns/${id(c.campaignId, "campaignId", op)}/${c.operation}`,
        },
      };
    case "campaign.sendTest": {
      const o = c.testOptions;
      const to = listOf(o.to);
      if (to.length > 5) throw new Error("MailCheap campaign.sendTest accepts at most 5 addresses");
      return {
        call: {
          method: "POST",
          path: `/campaigns/${id(c.campaignId, "campaignId", op)}/test`,
          body: compact({
            to: to.length > 0 ? to : undefined,
            saveAsDefault: o.saveAsDefault,
            contact: text(o.contact),
          }),
        },
      };
    }
    case "campaign.schedule":
    case "campaign.send": {
      const o = c.sendOptions;
      const schedule = c.operation === "schedule";
      return {
        call: {
          method: "POST",
          path: `/campaigns/${id(c.campaignId, "campaignId", op)}/${c.operation}`,
          body: compact({
            scheduledAt: schedule ? need(c.scheduledAt, "scheduledAt", op).trim() : undefined,
            timeZone: schedule ? text(o.timeZone) : undefined,
            audienceLimit: o.audienceLimit,
            segment: text(o.segmentId),
            checkTips: o.checkTips,
          }),
        },
      };
    }
    case "campaign.sendMore":
      return {
        call: {
          method: "POST",
          path: `/campaigns/${id(c.campaignId, "campaignId", op)}/send-more`,
          body: compact({ additional: c.additional }),
        },
      };
    case "campaign.getReport":
      return {
        call: {
          method: "GET",
          path: `/campaigns/${id(c.campaignId, "campaignId", op)}/report`,
        },
      };
    case "campaign.getRecipients":
      return {
        call: {
          method: "GET",
          path: `/campaigns/${id(c.campaignId, "campaignId", op)}/recipients`,
          query: { filter: c.recipientFilter },
        },
        list: { itemsKey: "recipients", mode: "cursor", pageMax: 100 },
      };

    // contact
    case "contact.create": {
      const f = c.contactFields;
      const tags = listOf(f.tags);
      return {
        call: {
          method: "POST",
          path: "/contacts",
          body: compact({
            newsletter: nl,
            email: need(c.email, "email", op).trim(),
            firstName: text(f.firstName),
            tags: tags.length > 0 ? tags : undefined,
            fields: json(f.fields, "fields", "object"),
            source: text(f.source),
            resubscribe: f.resubscribe,
            ip: text(f.ip),
          }),
        },
      };
    }
    case "contact.get":
      return {
        call: {
          method: "GET",
          path: `/contacts/${id(c.contactId, "contactId", op)}`,
          query: { newsletter: nl },
        },
      };
    case "contact.getAll": {
      const f = c.filters;
      return {
        call: {
          method: "GET",
          path: "/contacts",
          query: {
            newsletter: nl,
            status: f.status,
            segment: text(f.segmentId),
            tag: text(f.tag),
            source: text(f.source),
            signedUpSince: text(f.signedUpSince),
            signedUpBefore: text(f.signedUpBefore),
            search: text(f.search),
          },
        },
        list: { itemsKey: "contacts", mode: "cursor", pageMax: 100 },
      };
    }
    case "contact.update": {
      const f = c.contactFields;
      // An empty text removes the value, so empty text is kept. An unset field is left out.
      const tags = f.tags === undefined ? undefined : listOf(f.tags);
      return {
        call: {
          method: "PATCH",
          path: `/contacts/${id(c.contactId, "contactId", op)}/details`,
          body: compact({
            newsletter: nl,
            firstName: f.firstName,
            tags,
            fields: json(f.fields, "fields", "object"),
          }),
        },
      };
    }
    case "contact.updateStatus":
      return {
        call: {
          method: "PATCH",
          path: `/contacts/${id(c.contactId, "contactId", op)}`,
          body: compact({
            newsletter: nl,
            status: c.status,
            consent: c.consent ? true : undefined,
          }),
        },
      };
    case "contact.delete":
      return {
        call: {
          method: "DELETE",
          path: `/contacts/${id(c.contactId, "contactId", op)}`,
          query: { newsletter: nl },
        },
      };
    case "contact.addTags":
    case "contact.removeTags": {
      const contacts = listOf(need(c.contacts, "contacts", op));
      const tags = listOf(need(c.tags, "tags", op));
      if (contacts.length > 1000) throw new Error(`MailCheap ${op} accepts at most 1000 contacts`);
      if (tags.length > 10) throw new Error(`MailCheap ${op} accepts at most 10 tags`);
      return {
        call: {
          method: "POST",
          path: c.operation === "addTags" ? "/contacts/tag" : "/contacts/untag",
          body: compact({ newsletter: nl, contacts, tags }),
        },
      };
    }

    // segment
    case "segment.create":
    case "segment.update": {
      const create = c.operation === "create";
      return {
        call: {
          method: create ? "POST" : "PATCH",
          path: create ? "/segments" : `/segments/${id(c.segmentId, "segmentId", op)}`,
          body: compact({
            newsletter: create ? nl : undefined,
            name: create ? need(c.name, "name", op) : text(c.name),
            match: c.match,
            conditions: create
              ? conditionsOf(c, op)
              : c.conditions?.trim()
                ? conditionsOf(c, op)
                : undefined,
          }),
        },
      };
    }
    case "segment.get":
      return { call: { method: "GET", path: `/segments/${id(c.segmentId, "segmentId", op)}` } };
    case "segment.getAll":
      return {
        call: { method: "GET", path: "/segments", query: { newsletter: nl } },
        list: { itemsKey: "segments", mode: "all" },
      };
    case "segment.delete":
      return { call: { method: "DELETE", path: `/segments/${id(c.segmentId, "segmentId", op)}` } };
    case "segment.count":
      return {
        call: {
          method: "POST",
          path: "/segments/count",
          body: compact({ newsletter: nl, match: c.match, conditions: conditionsOf(c, op) }),
        },
      };

    // author
    case "author.create":
    case "author.update": {
      const f = c.authorFields;
      const create = c.operation === "create";
      return {
        call: {
          method: create ? "POST" : "PATCH",
          path: create ? "/authors" : `/authors/${id(c.authorId, "authorId", op)}`,
          body: compact({
            newsletter: create ? nl : undefined,
            name: create ? need(c.name, "name", op) : text(c.name),
            email: text(f.email),
            imageUrl: f.imageUrl,
            showOnWeb: f.showOnWeb,
            showInEmails: f.showInEmails,
            isDefault: create ? undefined : f.isDefault,
          }),
        },
      };
    }
    case "author.getAll":
      return {
        call: { method: "GET", path: "/authors", query: { newsletter: nl } },
        list: { itemsKey: "authors", mode: "all" },
      };
    case "author.delete":
      return { call: { method: "DELETE", path: `/authors/${id(c.authorId, "authorId", op)}` } };

    // newsletter
    case "newsletter.get":
      return {
        call: { method: "GET", path: `/newsletters/${id(c.newsletterId, "newsletterId", op)}` },
      };
    case "newsletter.getAll":
      return {
        call: { method: "GET", path: "/newsletters" },
        list: { itemsKey: "newsletters", mode: "all" },
      };

    // automation
    case "automation.get":
      return {
        call: { method: "GET", path: `/automations/${id(c.automationId, "automationId", op)}` },
      };
    case "automation.getAll":
      return {
        call: { method: "GET", path: "/automations", query: { newsletter: nl } },
        list: { itemsKey: "automations", mode: "all" },
      };
    case "automation.turnOn":
    case "automation.turnOff":
      return {
        call: {
          method: "POST",
          path: `/automations/${id(c.automationId, "automationId", op)}/${
            c.operation === "turnOn" ? "on" : "off"
          }`,
        },
      };
    case "automation.addContact":
      return {
        call: {
          method: "POST",
          path: `/automations/${id(c.automationId, "automationId", op)}/people`,
          body: { contact: need(c.contactId, "contactId", op).trim() },
        },
      };
    case "automation.removeContact":
      return {
        call: {
          method: "DELETE",
          path: `/automations/${id(c.automationId, "automationId", op)}/people/${id(c.contactId, "contactId", op)}`,
        },
      };

    // image
    case "image.upload": {
      if (c.imageSource === "url") {
        const url = need(c.imageUrl, "imageUrl", op).trim();
        if (!/^https:\/\//i.test(url)) throw new Error('"imageUrl" must start with https://');
        return {
          call: {
            method: "POST",
            path: "/images",
            body: compact({ url, fileName: text(c.fileName) }),
          },
        };
      }
      const file = readBinary(input, need(c.binaryProperty, "binaryProperty", op).trim());
      if (!IMAGE_TYPES.includes(file.mimeType)) {
        throw new Error(
          `MailCheap ${op}: the file type "${file.mimeType}" is not allowed. Use PNG, JPEG, GIF, or WebP`,
        );
      }
      return {
        call: {
          method: "POST",
          path: "/images",
          body: compact({
            base64: file.data,
            fileName: text(c.fileName) ?? file.fileName,
            contentType: file.mimeType,
          }),
        },
      };
    }
    case "image.getAll":
      return {
        call: { method: "GET", path: "/images" },
        list: { itemsKey: "images", mode: "cursor", pageMax: 100 },
      };

    // domain
    case "domain.getAll":
      return {
        call: { method: "GET", path: "/domains" },
        list: { itemsKey: "domains", mode: "all" },
      };
    case "domain.add":
      return {
        call: {
          method: "POST",
          path: "/domains",
          body: { domain: need(c.domain, "domain", op).trim() },
        },
      };
    case "domain.check":
      return {
        call: { method: "POST", path: `/domains/${id(c.domainId, "domainId", op)}/check` },
      };
    case "domain.remove":
      return { call: { method: "DELETE", path: `/domains/${id(c.domainId, "domainId", op)}` } };
  }
  throw new Error(`Unknown MailCheap operation "${op}"`);
}
