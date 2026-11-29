// SPDX-License-Identifier: AGPL-3.0-only
import type { Call, Query } from "./api";
import type { BeehiivConfig } from "./config";

export type BeehiivRequest = {
  call: Call;
  /** A list: the node follows the pages. */
  list?: true;
};

export const csv = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`beehiiv ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be safe there: letters, digits, "_" and "-" only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^[A-Za-z0-9_-]{3,100}$/.test(text)) {
    throw new Error(`beehiiv ${operation}: "${name}" is not an ID`);
  }
  return text;
};

/** An object without the keys that have no value. */
const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(body).filter(
      ([, value]) =>
        value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0),
    ),
  );

/** The name and value pairs that beehiiv wants for custom fields. */
const customFieldsOf = (fields: Record<string, unknown> | undefined) => {
  const list = Object.entries(fields ?? {})
    .filter(([name, value]) => name.trim() !== "" && value !== undefined)
    .map(([name, value]) => ({ name: name.trim(), value }));
  return list.length > 0 ? list : undefined;
};

const pub = (c: BeehiivConfig, op: string) =>
  `/publications/${id(c.publicationId, "publicationId", op)}`;
const withoutAll = (value: string | undefined): string | undefined =>
  value === "all" ? undefined : value;

/** The beehiiv call for one operation, without the network. */
export function buildRequest(c: BeehiivConfig): BeehiivRequest {
  const op = `${c.resource}.${c.operation}`;

  switch (op) {
    case "subscription.create": {
      const f = c.additionalFields;
      return {
        call: {
          method: "POST",
          path: `${pub(c, op)}/subscriptions`,
          body: compact({
            email: need(c.email, "email", op).trim(),
            reactivate_existing: f.reactivateExisting,
            send_welcome_email: f.sendWelcomeEmail,
            double_opt_override: f.doubleOptOverride,
            tier: f.tier,
            premium_tiers: csv(f.premiumTiers),
            premium_tier_ids: csv(f.premiumTierIds),
            stripe_customer_id: f.stripeCustomerId,
            utm_source: f.utmSource,
            utm_medium: f.utmMedium,
            utm_campaign: f.utmCampaign,
            utm_term: f.utmTerm,
            utm_content: f.utmContent,
            referring_site: f.referringSite,
            referral_code: f.referralCode,
            automation_ids: csv(f.automationIds),
            newsletter_list_ids: csv(f.newsletterListIds),
            skip_newsletter_list_auto_subscribe: f.skipNewsletterListAutoSubscribe,
            complimentary_gift_id: f.complimentaryGiftId,
            custom_fields: customFieldsOf(f.customFields),
          }),
        },
      };
    }
    case "subscription.get": {
      const where =
        c.identifyBy === "id"
          ? id(c.subscriptionId, "subscriptionId", op)
          : `by_email/${encodeURIComponent(need(c.email, "email", op).trim())}`;
      return {
        call: {
          method: "GET",
          path: `${pub(c, op)}/subscriptions/${where}`,
          query: { "expand[]": c.expandSubscription },
        },
      };
    }
    case "subscription.getAll": {
      const f = c.filters;
      return {
        list: true,
        call: {
          method: "GET",
          path: `${pub(c, op)}/subscriptions`,
          query: {
            "expand[]": c.expandSubscription,
            status: f.status,
            tier: f.tier,
            "premium_tiers[]": csv(f.premiumTiers),
            "premium_tier_ids[]": csv(f.premiumTierIds),
            email: f.email?.trim(),
            creation_date: f.creationDate?.trim(),
            direction: f.direction,
          },
        },
      };
    }
    case "subscription.update": {
      const f = c.updateFields;
      const where =
        c.identifyBy === "id"
          ? id(c.subscriptionId, "subscriptionId", op)
          : `by_email/${encodeURIComponent(need(c.email, "email", op).trim())}`;
      return {
        call: {
          method: "PUT",
          path: `${pub(c, op)}/subscriptions/${where}`,
          body: compact({
            email: f.newEmail?.trim(),
            tier: f.tier,
            premium_tiers: csv(f.premiumTiers),
            premium_tier_ids: csv(f.premiumTierIds),
            stripe_customer_id: f.stripeCustomerId,
            unsubscribe: f.unsubscribe,
            newsletter_list_ids: csv(f.newsletterListIds),
            unsubscribe_newsletter_list_ids: csv(f.unsubscribeNewsletterListIds),
            complimentary_gift_id: f.complimentaryGiftId,
            custom_fields: customFieldsOf(f.customFields),
          }),
        },
      };
    }
    case "subscription.delete":
      return {
        call: {
          method: "DELETE",
          path: `${pub(c, op)}/subscriptions/${id(c.subscriptionId, "subscriptionId", op)}`,
        },
      };
    case "subscription.addTag":
    case "subscription.removeTag": {
      const tags = csv(c.tags);
      if (tags.length === 0) throw new Error(`beehiiv ${op} needs "tags"`);
      return {
        call: {
          method: c.operation === "addTag" ? "POST" : "DELETE",
          path: `${pub(c, op)}/subscriptions/${id(c.subscriptionId, "subscriptionId", op)}/tags`,
          body: { tags },
        },
      };
    }

    case "post.create": {
      const f = c.postFields;
      return {
        call: {
          method: "POST",
          path: `${pub(c, op)}/posts`,
          body: compact({
            title: need(c.title, "title", op),
            subtitle: c.subtitle,
            body_content: need(c.bodyContent, "bodyContent", op),
            status: f.status,
            scheduled_at: f.scheduledAt?.trim(),
            post_template_id: f.postTemplateId?.trim(),
            content_tags: csv(f.contentTags),
            thumbnail_image_url: f.thumbnailImageUrl?.trim(),
            newsletter_list_id: f.newsletterListId?.trim(),
            guest_author_ids: csv(f.guestAuthorIds),
            email_capture_type_override: f.emailCaptureType,
          }),
        },
      };
    }
    case "post.get":
      return {
        call: {
          method: "GET",
          path: `${pub(c, op)}/posts/${id(c.postId, "postId", op)}`,
          query: { expand: c.expandPost },
        },
      };
    case "post.getAll": {
      const f = c.postFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: `${pub(c, op)}/posts`,
          query: {
            expand: c.expandPost,
            audience: f.audience,
            platform: f.platform,
            status: f.status,
            "content_tags[]": csv(f.contentTags),
            "slugs[]": csv(f.slugs),
            "authors[]": csv(f.authors),
            premium_tiers: csv(f.premiumTiers),
            hidden_from_feed: f.hiddenFromFeed,
            order_by: f.orderBy,
            direction: f.direction,
          },
        },
      };
    }
    case "post.delete":
      return {
        call: { method: "DELETE", path: `${pub(c, op)}/posts/${id(c.postId, "postId", op)}` },
      };

    case "publication.get":
      return {
        call: { method: "GET", path: pub(c, op), query: { expand: c.expandPublication } },
      };
    case "publication.getAll":
      return {
        list: true,
        call: { method: "GET", path: "/publications", query: { expand: c.expandPublication } },
      };

    case "segment.get":
      return {
        call: {
          method: "GET",
          path: `${pub(c, op)}/segments/${id(c.segmentId, "segmentId", op)}`,
          query: { "expand[]": c.includeStats ? ["stats"] : [] },
        },
      };
    case "segment.getAll": {
      const f = c.segmentFilters;
      const query: Query = {
        type: withoutAll(f.type),
        status: withoutAll(f.status),
        direction: f.direction,
        "expand[]": c.includeStats ? ["stats"] : [],
      };
      return { list: true, call: { method: "GET", path: `${pub(c, op)}/segments`, query } };
    }
    case "segment.getMembers":
      return {
        list: true,
        call: {
          method: "GET",
          path: `${pub(c, op)}/segments/${id(c.segmentId, "segmentId", op)}/members`,
          query: { "expand[]": c.expandSubscription },
        },
      };
    case "segment.delete":
      return {
        call: {
          method: "DELETE",
          path: `${pub(c, op)}/segments/${id(c.segmentId, "segmentId", op)}`,
        },
      };

    case "customField.create":
      return {
        call: {
          method: "POST",
          path: `${pub(c, op)}/custom_fields`,
          body: { kind: c.kind, display: need(c.display, "display", op).trim() },
        },
      };
    case "customField.getAll":
      return { list: true, call: { method: "GET", path: `${pub(c, op)}/custom_fields` } };
    case "customField.update":
      return {
        call: {
          method: "PUT",
          path: `${pub(c, op)}/custom_fields/${id(c.customFieldId, "customFieldId", op)}`,
          body: { display: need(c.display, "display", op).trim() },
        },
      };
    case "customField.delete":
      return {
        call: {
          method: "DELETE",
          path: `${pub(c, op)}/custom_fields/${id(c.customFieldId, "customFieldId", op)}`,
        },
      };

    case "automation.getAll":
      return {
        list: true,
        call: {
          method: "GET",
          path: `${pub(c, op)}/automations`,
          query: { "expand[]": c.includeStats ? ["stats"] : [] },
        },
      };
    case "automation.addSubscriber": {
      const email = c.email?.trim();
      const subscriptionId = c.subscriptionId?.trim();
      if (!email && !subscriptionId)
        throw new Error(`beehiiv ${op} needs "email" or "subscriptionId"`);
      return {
        call: {
          method: "POST",
          path: `${pub(c, op)}/automations/${id(c.automationId, "automationId", op)}/journeys`,
          body: compact({
            email,
            subscription_id: subscriptionId ? id(subscriptionId, "subscriptionId", op) : undefined,
            double_opt_override: c.doubleOptOverride,
          }),
        },
      };
    }

    case "tier.getAll":
      return {
        list: true,
        call: { method: "GET", path: `${pub(c, op)}/tiers`, query: { "expand[]": c.expandTier } },
      };
    case "referralProgram.get":
      return { list: true, call: { method: "GET", path: `${pub(c, op)}/referral_program` } };
  }
  throw new Error(`Unknown beehiiv operation "${op}"`);
}
