// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { KlaviyoConfig } from "./config";

export type KlaviyoRequest = {
  call: Call;
  /** A list call follows cursor pagination in `links.next`. */
  list?: boolean;
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Klaviyo ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be letters, digits, `_`, or `-` only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(text)) {
    throw new Error(`Klaviyo ${operation}: "${name}" is not a valid ID`);
  }
  return text;
};

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** IDs with commas between. */
export const idsOf = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const clean = (value: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined));

function profileAttributes(c: KlaviyoConfig): Record<string, unknown> {
  const properties = c.profileProperties ?? {};
  return clean({
    email: text(c.email),
    phone_number: text(c.phoneNumber),
    external_id: text(c.externalId),
    first_name: text(c.firstName),
    last_name: text(c.lastName),
    organization: text(c.organization),
    title: text(c.title),
    image: text(c.image),
    properties: Object.keys(properties).length > 0 ? properties : undefined,
  });
}

function profileRelationshipIds(c: KlaviyoConfig, operation: string) {
  const ids = idsOf(c.profileIds);
  if (ids.length === 0) throw new Error(`Klaviyo ${operation} needs "profileIds"`);
  for (const value of ids) id(value, "profileIds", operation);
  return ids.map((profileId) => ({ type: "profile", id: profileId }));
}

function eventBody(c: KlaviyoConfig, operation: string): Record<string, unknown> {
  const metricName = text(c.metricName);
  need(metricName, "metricName", operation);

  const profileEmail = text(c.eventProfileEmail);
  const profileId = text(c.eventProfileId);
  if (!profileEmail && !profileId) {
    throw new Error(`Klaviyo ${operation} needs "eventProfileEmail" or "eventProfileId"`);
  }

  const profileData = profileId
    ? clean({ type: "profile", id: id(profileId, "eventProfileId", operation) })
    : { type: "profile", attributes: clean({ email: profileEmail }) };

  const properties = c.eventProperties ?? {};
  return {
    data: {
      type: "event",
      attributes: clean({
        properties: Object.keys(properties).length > 0 ? properties : undefined,
        time: text(c.eventTime),
        value: c.eventValue,
        unique_id: text(c.uniqueId),
        metric: {
          data: {
            type: "metric",
            attributes: { name: metricName },
          },
        },
        profile: { data: profileData },
      }),
    },
  };
}

/** The Klaviyo call for one operation, without the network. */
export function buildRequest(c: KlaviyoConfig): KlaviyoRequest {
  const op = `${c.resource}.${c.operation}`;
  switch (op) {
    case "profile.getMany":
      return { list: true, call: { method: "GET", path: "/api/profiles" } };
    case "profile.get":
      return { call: { method: "GET", path: `/api/profiles/${id(c.profileId, "profileId", op)}` } };
    case "profile.create":
      return {
        call: {
          method: "POST",
          path: "/api/profiles",
          body: { data: { type: "profile", attributes: profileAttributes(c) } },
        },
      };
    case "profile.update": {
      const profileId = id(c.profileId, "profileId", op);
      return {
        call: {
          method: "PATCH",
          path: `/api/profiles/${profileId}`,
          body: { data: { type: "profile", id: profileId, attributes: profileAttributes(c) } },
        },
      };
    }

    case "list.getMany":
      return { list: true, call: { method: "GET", path: "/api/lists" } };
    case "list.get":
      return { call: { method: "GET", path: `/api/lists/${id(c.listId, "listId", op)}` } };
    case "list.create":
      return {
        call: {
          method: "POST",
          path: "/api/lists",
          body: {
            data: {
              type: "list",
              attributes: { name: need(text(c.listName), "listName", op) },
            },
          },
        },
      };
    case "list.addProfiles":
      return {
        call: {
          method: "POST",
          path: `/api/lists/${id(c.listId, "listId", op)}/relationships/profiles`,
          body: { data: profileRelationshipIds(c, op) },
        },
      };
    case "list.removeProfiles":
      return {
        call: {
          method: "DELETE",
          path: `/api/lists/${id(c.listId, "listId", op)}/relationships/profiles`,
          body: { data: profileRelationshipIds(c, op) },
        },
      };

    case "event.getMany":
      return { list: true, call: { method: "GET", path: "/api/events" } };
    case "event.get":
      return { call: { method: "GET", path: `/api/events/${id(c.eventId, "eventId", op)}` } };
    case "event.create":
      return { call: { method: "POST", path: "/api/events", body: eventBody(c, op) } };

    case "campaign.getMany":
      return {
        list: true,
        call: {
          method: "GET",
          path: "/api/campaigns",
          query: { filter: `equals(messages.channel,'${c.campaignChannel}')` },
        },
      };
    case "campaign.get":
      return {
        call: { method: "GET", path: `/api/campaigns/${id(c.campaignId, "campaignId", op)}` },
      };

    default:
      throw new Error(`Klaviyo does not know the operation "${op}"`);
  }
}
