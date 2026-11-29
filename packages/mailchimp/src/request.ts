// SPDX-License-Identifier: AGPL-3.0-only
import { type Call, subscriberHash } from "./api";
import type { MailchimpConfig } from "./config";

export type MailchimpRequest = {
  call: Call;
  /** A list: the items are in this key of each page. */
  itemsKey?: string;
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Mailchimp ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be letters, digits, `_`, or `-` only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(text)) {
    throw new Error(`Mailchimp ${operation}: "${name}" is not a valid ID`);
  }
  return text;
};

const emailOf = (value: string | undefined, operation: string): string => {
  const text = need(value, "email", operation).trim();
  if (!/^[^\s@]+@[^\s@]+$/.test(text)) {
    throw new Error(`Mailchimp ${operation}: "email" is not an email address`);
  }
  return text;
};

/** Names with commas between. */
export const namesOf = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

/** A value of a `true` or `false` field. A text such as "true" counts too. */
const flag = (value: unknown): boolean => value === true || String(value).toLowerCase() === "true";

const listPath = (c: MailchimpConfig, operation: string) =>
  `/lists/${id(c.list, "list", operation)}`;
const memberPath = (c: MailchimpConfig, operation: string) =>
  `${listPath(c, operation)}/members/${subscriberHash(emailOf(c.email, operation))}`;

/** The location of a member. Mailchimp needs both numbers. */
function locationOf(c: MailchimpConfig, operation: string) {
  if (c.latitude === undefined && c.longitude === undefined) return undefined;
  if (c.latitude === undefined || c.longitude === undefined) {
    throw new Error(`Mailchimp ${operation} needs both "latitude" and "longitude"`);
  }
  return { latitude: c.latitude, longitude: c.longitude };
}

/** The body to create or update a member. Empty fields are left out. */
function memberBody(c: MailchimpConfig, operation: string): Record<string, unknown> {
  const interests = Object.fromEntries(
    Object.entries(c.interests ?? {}).map(([key, value]) => [key, flag(value)]),
  );
  const mergeFields = c.mergeFields ?? {};
  const body: Record<string, unknown> = {
    email_type: c.emailType,
    merge_fields: Object.keys(mergeFields).length > 0 ? mergeFields : undefined,
    interests: Object.keys(interests).length > 0 ? interests : undefined,
    language: c.language?.trim() || undefined,
    vip: c.vip,
    location: locationOf(c, operation),
    ip_signup: c.ipSignup?.trim() || undefined,
    ip_opt: c.ipOptIn?.trim() || undefined,
    timestamp_signup: c.timestampSignup?.trim() || undefined,
    timestamp_opt: c.timestampOpt?.trim() || undefined,
  };
  return body;
}

const clean = (body: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

/** Tag names as the body of a tag call. */
function tagsBody(c: MailchimpConfig, status: "active" | "inactive", operation: string) {
  const names = namesOf(c.tags);
  if (names.length === 0) throw new Error(`Mailchimp ${operation} needs "tags"`);
  return {
    tags: names.map((name) => ({ name, status })),
    is_syncing: c.isSyncing ? true : undefined,
  };
}

/** The Mailchimp call for one operation, without the network. */
export function buildRequest(c: MailchimpConfig): MailchimpRequest {
  const op = `${c.resource}.${c.operation}`;
  switch (op) {
    case "member.create": {
      const body = memberBody(c, op);
      const tags = namesOf(c.memberTags);
      return {
        call: {
          method: "POST",
          path: `${listPath(c, op)}/members`,
          body: clean({
            email_address: emailOf(c.email, op),
            status: c.status,
            ...body,
            tags: tags.length > 0 ? tags : undefined,
          }),
        },
      };
    }
    case "member.update":
      return {
        call: {
          method: "PUT",
          path: memberPath(c, op),
          query: c.skipMergeValidation ? { skip_merge_validation: true } : undefined,
          body: clean({
            email_address: emailOf(c.email, op),
            status_if_new: c.statusIfNew,
            status: c.updateStatus,
            ...memberBody(c, op),
          }),
        },
      };
    case "member.get":
      return { call: { method: "GET", path: memberPath(c, op) } };
    case "member.delete":
      return c.deletePermanent
        ? { call: { method: "POST", path: `${memberPath(c, op)}/actions/delete-permanent` } }
        : { call: { method: "DELETE", path: memberPath(c, op) } };
    case "member.getAll": {
      const f = c.memberFilters;
      return {
        itemsKey: "members",
        call: {
          method: "GET",
          path: `${listPath(c, op)}/members`,
          query: {
            status: f.status,
            email_type: f.emailType,
            before_last_changed: f.beforeLastChanged?.trim(),
            since_last_changed: f.sinceLastChanged?.trim(),
            before_timestamp_opt: f.beforeTimestampOpt?.trim(),
            since_timestamp_opt: f.sinceTimestampOpt?.trim(),
          },
        },
      };
    }
    case "memberTag.create":
      return {
        call: {
          method: "POST",
          path: `${memberPath(c, op)}/tags`,
          body: clean(tagsBody(c, "active", op)),
        },
      };
    case "memberTag.delete":
      return {
        call: {
          method: "POST",
          path: `${memberPath(c, op)}/tags`,
          body: clean(tagsBody(c, "inactive", op)),
        },
      };
    case "listGroup.getAll": {
      const category = c.categoryId?.trim();
      return category
        ? {
            itemsKey: "interests",
            call: {
              method: "GET",
              path: `${listPath(c, op)}/interest-categories/${id(category, "categoryId", op)}/interests`,
            },
          }
        : {
            itemsKey: "categories",
            call: { method: "GET", path: `${listPath(c, op)}/interest-categories` },
          };
    }
    case "campaign.getAll": {
      const f = c.campaignFilters;
      return {
        itemsKey: "campaigns",
        call: {
          method: "GET",
          path: "/campaigns",
          query: {
            status: f.status,
            list_id: f.list?.trim(),
            before_create_time: f.beforeCreateTime?.trim(),
            since_create_time: f.sinceCreateTime?.trim(),
            before_send_time: f.beforeSendTime?.trim(),
            since_send_time: f.sinceSendTime?.trim(),
            sort_field: f.sortField,
            sort_dir: f.sortDirection,
          },
        },
      };
    }
    case "campaign.get":
      return { call: { method: "GET", path: `/campaigns/${id(c.campaignId, "campaignId", op)}` } };
    case "campaign.delete":
      return {
        call: { method: "DELETE", path: `/campaigns/${id(c.campaignId, "campaignId", op)}` },
      };
    case "campaign.replicate":
      return {
        call: {
          method: "POST",
          path: `/campaigns/${id(c.campaignId, "campaignId", op)}/actions/replicate`,
        },
      };
    case "campaign.resend":
      return {
        call: {
          method: "POST",
          path: `/campaigns/${id(c.campaignId, "campaignId", op)}/actions/create-resend`,
        },
      };
    case "campaign.send":
      return {
        call: {
          method: "POST",
          path: `/campaigns/${id(c.campaignId, "campaignId", op)}/actions/send`,
        },
      };
    default:
      throw new Error(`Mailchimp does not know the operation "${op}"`);
  }
}
