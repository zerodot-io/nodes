// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { DripConfig } from "./config";

export type DripRequest = {
  call: Call;
  /** A list: the items are in this key of each page. */
  itemsKey?: string;
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Drip ${operation} needs "${name}"`);
  }
  return value;
};

const text = (value: string | undefined, name: string, operation: string): string =>
  need(value, name, operation).trim();

const emailOf = (value: string | undefined, name: string, operation: string): string => {
  const valueText = text(value, name, operation);
  if (!/^[^\s@]+@[^\s@]+$/.test(valueText)) {
    throw new Error(`Drip ${operation}: "${name}" is not an email address`);
  }
  return valueText;
};

const pathId = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(text(value, name, operation));

const clean = (body: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(body).filter(([, value]) => {
      if (value === undefined) return false;
      if (Array.isArray(value) && value.length === 0) return false;
      return true;
    }),
  );

const accountPath = (accountId: string) => `/v2/${encodeURIComponent(accountId)}`;

function subscriberBody(c: DripConfig, op: string): Record<string, unknown> {
  const email = c.email?.trim();
  const id = c.subscriberId?.trim();
  if (!email && !id) throw new Error(`Drip ${op} needs "email" or "subscriberId"`);
  if (email) emailOf(email, "email", op);
  const customFields = c.customFields ?? {};
  return clean({
    email: email || undefined,
    id: id || undefined,
    new_email: c.newEmail?.trim() || undefined,
    time_zone: c.timeZone?.trim() || undefined,
    utc_offset: c.utcOffset,
    ip_address: c.ipAddress?.trim() || undefined,
    custom_fields: Object.keys(customFields).length > 0 ? customFields : undefined,
    tags: c.tags && c.tags.length > 0 ? c.tags : undefined,
    remove_tags: c.removeTags && c.removeTags.length > 0 ? c.removeTags : undefined,
    prospect: c.prospect,
    base_lead_score: c.baseLeadScore,
    eu_consent: c.euConsent,
    eu_consent_message: c.euConsentMessage?.trim() || undefined,
  });
}

/** The Drip call for one operation, without the network. */
export function buildRequest(c: DripConfig, accountId: string): DripRequest {
  const op = `${c.resource}.${c.operation}`;
  const base = accountPath(accountId);

  switch (op) {
    case "subscriber.createOrUpdate":
      return {
        call: {
          method: "POST",
          path: `${base}/subscribers`,
          body: { subscribers: [subscriberBody(c, op)] },
        },
      };
    case "subscriber.get":
      return {
        call: {
          method: "GET",
          path: `${base}/subscribers/${pathId(c.idOrEmail, "idOrEmail", op)}`,
        },
      };
    case "subscriber.getMany":
      return {
        itemsKey: "subscribers",
        call: {
          method: "GET",
          path: `${base}/subscribers`,
          query: {
            status: c.status,
            tags: c.tagFilter?.trim() || undefined,
          },
        },
      };
    case "subscriber.unsubscribeAll":
      return {
        call: {
          method: "POST",
          path: `${base}/subscribers/${pathId(c.idOrEmail, "idOrEmail", op)}/unsubscribe_all`,
        },
      };
    case "subscriber.delete":
      return {
        call: {
          method: "DELETE",
          path: `${base}/subscribers/${pathId(c.idOrEmail, "idOrEmail", op)}`,
        },
      };
    case "tag.list":
      return { itemsKey: "tags", call: { method: "GET", path: `${base}/tags` } };
    case "tag.apply":
      return {
        call: {
          method: "POST",
          path: `${base}/tags`,
          body: {
            tags: [
              {
                email: emailOf(c.email, "email", op),
                tag: text(c.tag, "tag", op),
              },
            ],
          },
        },
      };
    case "tag.remove":
      return {
        call: {
          method: "DELETE",
          path: `${base}/subscribers/${pathId(c.idOrEmail, "idOrEmail", op)}/tags/${pathId(c.tag, "tag", op)}`,
        },
      };
    case "event.record": {
      const properties = c.properties ?? {};
      return {
        call: {
          method: "POST",
          path: `${base}/events`,
          body: {
            events: [
              clean({
                email: emailOf(c.email, "email", op),
                action: text(c.action, "action", op),
                occurred_at: c.occurredAt?.trim() || undefined,
                properties: Object.keys(properties).length > 0 ? properties : undefined,
              }),
            ],
          },
        },
      };
    }
    case "campaign.list":
      return { itemsKey: "campaigns", call: { method: "GET", path: `${base}/campaigns` } };
    case "campaign.get":
      return {
        call: {
          method: "GET",
          path: `${base}/campaigns/${pathId(c.campaignId, "campaignId", op)}`,
        },
      };
    case "campaign.activate":
      return {
        call: {
          method: "POST",
          path: `${base}/campaigns/${pathId(c.campaignId, "campaignId", op)}/activate`,
        },
      };
    case "campaign.pause":
      return {
        call: {
          method: "POST",
          path: `${base}/campaigns/${pathId(c.campaignId, "campaignId", op)}/pause`,
        },
      };
    case "campaign.subscribe":
      return {
        call: {
          method: "POST",
          path: `${base}/campaigns/${pathId(c.campaignId, "campaignId", op)}/subscribers`,
          body: {
            subscribers: [
              clean({
                email: emailOf(c.email, "email", op),
                double_optin: c.doubleOptin,
                starting_email_index: c.startingEmailIndex,
                reactivate_if_removed: c.reactivationLongTermInactive,
              }),
            ],
          },
        },
      };
    case "workflow.list":
      return { itemsKey: "workflows", call: { method: "GET", path: `${base}/workflows` } };
    case "workflow.get":
      return {
        call: {
          method: "GET",
          path: `${base}/workflows/${pathId(c.workflowId, "workflowId", op)}`,
        },
      };
    case "workflow.activate":
      return {
        call: {
          method: "POST",
          path: `${base}/workflows/${pathId(c.workflowId, "workflowId", op)}/activate`,
        },
      };
    case "workflow.pause":
      return {
        call: {
          method: "POST",
          path: `${base}/workflows/${pathId(c.workflowId, "workflowId", op)}/pause`,
        },
      };
    case "workflow.startSubscriber":
      return {
        call: {
          method: "POST",
          path: `${base}/workflows/${pathId(c.workflowId, "workflowId", op)}/subscribers`,
          body: { subscribers: [{ email: emailOf(c.email, "email", op) }] },
        },
      };
    case "workflow.removeSubscriber":
      return {
        call: {
          method: "DELETE",
          path: `${base}/workflows/${pathId(c.workflowId, "workflowId", op)}/subscribers/${pathId(c.idOrEmail, "idOrEmail", op)}`,
        },
      };
    default:
      throw new Error(`Drip does not know the operation "${op}"`);
  }
}
