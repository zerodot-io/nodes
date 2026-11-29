// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { GhostConfig, Resource } from "./config";

export type GhostRequest = {
  call: Call;
  /** The key in the answer that has the item or the items, for example `posts`. */
  key: string;
  /** A list: the node follows the pages. */
  list?: true;
  /** An update that needs `updated_at`: the node gets it with this call first. */
  prefetch?: { call: Call };
  /** An image upload: the node reads the file and adds it to the call. */
  upload?: { source: string; property: string; url?: string; fileName?: string };
};

export const csv = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Ghost ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be safe there: letters, digits, "_" and "-" only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(text)) {
    throw new Error(`Ghost ${operation}: "${name}" is not an ID`);
  }
  return text;
};

/** A slug goes in a path too. It has no "/", "?", "#", or space. */
const slugOf = (value: string | undefined, operation: string): string => {
  const text = need(value, "slug", operation).trim();
  if (!/^[^/\\?#\s]{1,191}$/.test(text))
    throw new Error(`Ghost ${operation}: "slug" is not a slug`);
  return encodeURIComponent(text);
};

/** An object without the keys that have no value. */
const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(body).filter(
      ([, value]) =>
        value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0),
    ),
  );

/** Ghost wants the items in a list, under the name of the resource. */
const wrap = (key: string, item: Record<string, unknown>): Record<string, unknown> => ({
  [key]: [item],
});

const KEYS: Record<string, string> = {
  post: "posts",
  page: "pages",
  author: "authors",
  tag: "tags",
  tier: "tiers",
  settings: "settings",
  newsletter: "newsletters",
  offer: "offers",
  member: "members",
  user: "users",
  image: "images",
  site: "site",
  webhook: "webhooks",
};

const keyOf = (resource: Resource): string => KEYS[resource] ?? resource;

const trimmed = (value: string | undefined): string | undefined => value?.trim() || undefined;

/** The body of a post or a page. */
function contentBody(c: GhostConfig, op: string): Record<string, unknown> {
  const f = c.postFields;
  if (c.status === "scheduled" && !trimmed(f.publishedAt)) {
    throw new Error(`Ghost ${op}: the status "scheduled" needs "publishedAt"`);
  }
  return compact({
    title: op.endsWith(".create") ? need(c.title, "title", op) : c.title,
    [c.contentFormat === "html" ? "html" : "lexical"]: c.content,
    status: c.status,
    slug: trimmed(f.slug),
    tags: csv(f.tags),
    authors: csv(f.authors),
    featured: f.featured,
    visibility: f.visibility,
    custom_excerpt: f.customExcerpt,
    feature_image: trimmed(f.featureImage),
    feature_image_alt: f.featureImageAlt,
    feature_image_caption: f.featureImageCaption,
    published_at: trimmed(f.publishedAt),
    meta_title: f.metaTitle,
    meta_description: f.metaDescription,
    canonical_url: trimmed(f.canonicalUrl),
    custom_template: trimmed(f.customTemplate),
    codeinjection_head: f.codeinjectionHead,
    codeinjection_foot: f.codeinjectionFoot,
  });
}

/** The query that reads an item: include, fields, and formats. */
const readQuery = (c: GhostConfig) => ({
  include: trimmed(c.getOptions.include),
  fields: trimmed(c.getOptions.fields),
  formats: c.getOptions.formats,
});

/** The Ghost call for one operation, without the network. */
export function buildRequest(c: GhostConfig): GhostRequest {
  const op = `${c.resource}.${c.operation}`;
  const key = keyOf(c.resource);
  const path = `/${key}/`;

  switch (op) {
    // Reads that both APIs have.
    case "post.get":
    case "page.get":
    case "tag.get":
    case "author.get":
    case "user.get": {
      const where =
        c.identifyBy === "slug" ? `slug/${slugOf(c.slug, op)}/` : `${id(c.itemId, "itemId", op)}/`;
      return { key, call: { method: "GET", path: `${path}${where}`, query: readQuery(c) } };
    }
    case "tier.get":
    case "newsletter.get":
    case "offer.get":
    case "member.get":
      return {
        key,
        call: {
          method: "GET",
          path: `${path}${id(c.itemId, "itemId", op)}/`,
          query: readQuery(c),
        },
      };
    case "post.getAll":
    case "page.getAll":
    case "author.getAll":
    case "tag.getAll":
    case "tier.getAll":
    case "newsletter.getAll":
    case "offer.getAll":
    case "member.getAll":
    case "user.getAll":
      return {
        key,
        list: true,
        call: {
          method: "GET",
          path,
          query: {
            ...readQuery(c),
            filter: trimmed(c.listOptions.filter),
            order: trimmed(c.listOptions.order),
          },
        },
      };
    case "settings.get":
      return { key, call: { method: "GET", path: "/settings/" } };
    case "site.get":
      return { key, call: { method: "GET", path: "/site/" } };

    case "post.create":
    case "page.create": {
      const f = c.postFields;
      return {
        key,
        call: {
          method: "POST",
          path,
          query: {
            source: c.content && c.contentFormat === "html" ? "html" : undefined,
            newsletter: trimmed(f.newsletter),
            email_segment: trimmed(f.emailSegment),
          },
          body: wrap(key, contentBody(c, op)),
        },
      };
    }
    case "post.update":
    case "page.update": {
      const f = c.postFields;
      const itemPath = `${path}${id(c.itemId, "itemId", op)}/`;
      const updatedAt = trimmed(c.updatedAt);
      const item = contentBody(c, op);
      return {
        key,
        // Ghost refuses an update without the time of the last change.
        prefetch: updatedAt
          ? undefined
          : { call: { method: "GET", path: itemPath, query: { fields: "updated_at" } } },
        call: {
          method: "PUT",
          path: itemPath,
          query: {
            source: c.content && c.contentFormat === "html" ? "html" : undefined,
            newsletter: trimmed(f.newsletter),
            email_segment: trimmed(f.emailSegment),
            save_revision: f.saveRevision ? true : undefined,
          },
          body: wrap(key, updatedAt ? { ...item, updated_at: updatedAt } : item),
        },
      };
    }
    case "post.delete":
    case "page.delete":
    case "tag.delete":
    case "member.delete":
    case "webhook.delete":
      return {
        key,
        call: { method: "DELETE", path: `${path}${id(c.itemId, "itemId", op)}/` },
      };
    case "post.copy":
    case "page.copy":
      return {
        key,
        call: { method: "POST", path: `${path}${id(c.itemId, "itemId", op)}/copy/` },
      };

    case "tag.create":
    case "tag.update": {
      const f = c.tagFields;
      const create = c.operation === "create";
      return {
        key,
        call: {
          method: create ? "POST" : "PUT",
          path: create ? path : `${path}${id(c.itemId, "itemId", op)}/`,
          body: wrap(
            key,
            compact({
              name: create ? need(c.name, "name", op) : trimmed(c.name),
              slug: trimmed(f.slug),
              description: f.description,
              feature_image: trimmed(f.featureImage),
              visibility: f.visibility,
              accent_color: trimmed(f.accentColor),
              meta_title: f.metaTitle,
              meta_description: f.metaDescription,
              canonical_url: trimmed(f.canonicalUrl),
            }),
          ),
        },
      };
    }

    case "tier.create":
    case "tier.update": {
      const f = c.tierFields;
      const create = c.operation === "create";
      return {
        key,
        call: {
          method: create ? "POST" : "PUT",
          path: create ? path : `${path}${id(c.itemId, "itemId", op)}/`,
          body: wrap(
            key,
            compact({
              name: create ? need(c.name, "name", op) : trimmed(c.name),
              description: f.description,
              visibility: f.visibility,
              welcome_page_url: trimmed(f.welcomePageUrl),
              benefits: csv(f.benefits),
              currency: trimmed(f.currency),
              monthly_price: f.monthlyPrice,
              yearly_price: f.yearlyPrice,
              trial_days: f.trialDays,
              active: f.active,
            }),
          ),
        },
      };
    }

    case "newsletter.create":
    case "newsletter.update": {
      const f = c.newsletterFields;
      const create = c.operation === "create";
      return {
        key,
        call: {
          method: create ? "POST" : "PUT",
          path: create ? path : `${path}${id(c.itemId, "itemId", op)}/`,
          query: { opt_in_existing: create && f.optInExisting ? true : undefined },
          body: wrap(
            key,
            compact({
              name: create ? need(c.name, "name", op) : trimmed(c.name),
              description: f.description,
              sender_name: f.senderName,
              sender_email: trimmed(f.senderEmail),
              sender_reply_to: f.senderReplyTo,
              status: f.status,
              visibility: f.visibility,
              subscribe_on_signup: f.subscribeOnSignup,
              sort_order: f.sortOrder,
              footer_content: f.footerContent,
              show_badge: f.showBadge,
            }),
          ),
        },
      };
    }

    case "offer.create":
    case "offer.update": {
      const f = c.offerFields;
      const create = c.operation === "create";
      const tier = trimmed(f.tierId);
      return {
        key,
        call: {
          method: create ? "POST" : "PUT",
          path: create ? path : `${path}${id(c.itemId, "itemId", op)}/`,
          body: wrap(
            key,
            compact({
              name: create ? need(c.name, "name", op) : trimmed(c.name),
              code: create ? need(f.code, "code", op).trim() : trimmed(f.code),
              display_title: f.displayTitle,
              display_description: f.displayDescription,
              type: create ? need(f.type, "type", op) : f.type,
              amount: create ? need(f.amount, "amount", op) : f.amount,
              cadence: create ? need(f.cadence, "cadence", op) : f.cadence,
              duration: create ? need(f.duration, "duration", op) : f.duration,
              duration_in_months: f.durationInMonths,
              currency: trimmed(f.currency),
              status: f.status,
              tier: create ? { id: id(tier, "tierId", op) } : tier ? { id: tier } : undefined,
            }),
          ),
        },
      };
    }

    case "member.create":
    case "member.update": {
      const f = c.memberFields;
      const create = c.operation === "create";
      return {
        key,
        call: {
          method: create ? "POST" : "PUT",
          path: create ? path : `${path}${id(c.itemId, "itemId", op)}/`,
          body: wrap(
            key,
            compact({
              email: create ? need(c.email, "email", op).trim() : trimmed(c.email),
              name: c.name,
              note: f.note,
              labels: csv(f.labels).map((name) => ({ name })),
              newsletters: csv(f.newsletters).map((newsletterId) => ({ id: newsletterId })),
              subscribed: f.subscribed,
            }),
          ),
        },
      };
    }

    case "image.upload":
      return {
        key,
        call: { method: "POST", path: "/images/upload/" },
        upload: {
          source: c.imageSource,
          property: c.binaryPropertyName,
          url: trimmed(c.imageUrl),
          fileName: trimmed(c.fileName),
        },
      };

    case "webhook.create":
    case "webhook.update": {
      const f = c.webhookFields;
      const create = c.operation === "create";
      return {
        key,
        call: {
          method: create ? "POST" : "PUT",
          path: create ? path : `${path}${id(c.itemId, "itemId", op)}/`,
          body: wrap(
            key,
            compact({
              event: create ? need(c.webhookEvent, "webhookEvent", op) : c.webhookEvent,
              target_url: create ? need(c.targetUrl, "targetUrl", op).trim() : trimmed(c.targetUrl),
              name: trimmed(c.name),
              // Ghost does not let a webhook change its secret after create.
              secret: create ? trimmed(f.secret) : undefined,
              api_version: trimmed(f.apiVersion),
            }),
          ),
        },
      };
    }
  }
  throw new Error(`Ghost does not support ${op}`);
}
