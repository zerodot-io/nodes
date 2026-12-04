// SPDX-License-Identifier: AGPL-3.0-only
import type { ActiveCampaignRequest, ListSpec } from "./api";
import type { ActiveCampaignConfig } from "./config";

export type BuiltRequest = {
  call: ActiveCampaignRequest;
  list?: ListSpec;
  /** Set for a delete. ActiveCampaign may return an empty body. */
  deletedId?: string;
};

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`ActiveCampaign ${operation} needs "${name}"`);
  return trimmed;
};

const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

const optionalNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const compact = (value: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry === undefined || entry === null || entry === "") continue;
    out[key] = entry;
  }
  return out;
};

function contactBody(config: ActiveCampaignConfig): Record<string, unknown> {
  const body = compact({
    email: optionalString(config.email),
    firstName: optionalString(config.firstName),
    lastName: optionalString(config.lastName),
    phone: optionalString(config.phone),
    ...asObject(config.contactFields),
  });
  return body;
}

function dealBody(config: ActiveCampaignConfig, includeTitle: boolean): Record<string, unknown> {
  return compact({
    ...(includeTitle ? { title: optionalString(config.dealTitle) } : {}),
    value: optionalNumber(config.dealValue),
    currency: optionalString(config.dealCurrency),
    contact: optionalString(config.dealContact),
    account: optionalString(config.dealAccount),
    group: optionalString(config.dealGroup),
    stage: optionalString(config.dealStage),
    owner: optionalString(config.dealOwner),
    ...asObject(config.dealFields),
  });
}

function accountBody(config: ActiveCampaignConfig, includeName: boolean): Record<string, unknown> {
  return compact({
    ...(includeName ? { name: optionalString(config.accountName) } : {}),
    accountUrl: optionalString(config.accountUrl),
    ...asObject(config.accountFields),
  });
}

/** The ActiveCampaign API request for one operation, without the network. */
export function buildRequest(config: ActiveCampaignConfig): BuiltRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "contact.create":
      return {
        call: {
          method: "POST",
          path: "/contacts",
          body: {
            contact: {
              ...contactBody(config),
              email: need(config.email, "email", op),
            },
          },
        },
      };
    case "contact.sync":
      return {
        call: {
          method: "POST",
          path: "/contact/sync",
          body: {
            contact: {
              ...contactBody(config),
              email: need(config.email, "email", op),
            },
          },
        },
      };
    case "contact.get":
      return {
        call: {
          method: "GET",
          path: `/contacts/${id(config.contactId, "contactId", op)}`,
        },
      };
    case "contact.getMany":
      return {
        call: { method: "GET", path: "/contacts" },
        list: { itemsKey: "contacts" },
      };
    case "contact.update": {
      const body = contactBody(config);
      return {
        call: {
          method: "PUT",
          path: `/contacts/${id(config.contactId, "contactId", op)}`,
          body: { contact: body },
        },
      };
    }
    case "contact.delete": {
      const contactId = need(config.contactId, "contactId", op);
      return {
        call: {
          method: "DELETE",
          path: `/contacts/${encodeURIComponent(contactId)}`,
        },
        deletedId: contactId,
      };
    }

    case "deal.create":
      return {
        call: {
          method: "POST",
          path: "/deals",
          body: {
            deal: {
              ...dealBody(config, true),
              title: need(config.dealTitle, "dealTitle", op),
            },
          },
        },
      };
    case "deal.get":
      return {
        call: { method: "GET", path: `/deals/${id(config.dealId, "dealId", op)}` },
      };
    case "deal.getMany":
      return {
        call: { method: "GET", path: "/deals" },
        list: { itemsKey: "deals" },
      };
    case "deal.update":
      return {
        call: {
          method: "PUT",
          path: `/deals/${id(config.dealId, "dealId", op)}`,
          body: { deal: dealBody(config, false) },
        },
      };
    case "deal.delete": {
      const dealId = need(config.dealId, "dealId", op);
      return {
        call: { method: "DELETE", path: `/deals/${encodeURIComponent(dealId)}` },
        deletedId: dealId,
      };
    }

    case "account.create":
      return {
        call: {
          method: "POST",
          path: "/accounts",
          body: {
            account: {
              ...accountBody(config, true),
              name: need(config.accountName, "accountName", op),
            },
          },
        },
      };
    case "account.get":
      return {
        call: { method: "GET", path: `/accounts/${id(config.accountId, "accountId", op)}` },
      };
    case "account.getMany":
      return {
        call: { method: "GET", path: "/accounts" },
        list: { itemsKey: "accounts" },
      };
    case "account.update":
      return {
        call: {
          method: "PUT",
          path: `/accounts/${id(config.accountId, "accountId", op)}`,
          body: { account: accountBody(config, false) },
        },
      };
    case "account.delete": {
      const accountId = need(config.accountId, "accountId", op);
      return {
        call: { method: "DELETE", path: `/accounts/${encodeURIComponent(accountId)}` },
        deletedId: accountId,
      };
    }

    case "tag.create":
      return {
        call: {
          method: "POST",
          path: "/tags",
          body: {
            tag: compact({
              tag: need(config.tagName, "tagName", op),
              tagType: optionalString(config.tagType) ?? "contact",
              description: optionalString(config.tagDescription),
            }),
          },
        },
      };
    case "tag.getMany":
      return {
        call: { method: "GET", path: "/tags" },
        list: { itemsKey: "tags" },
      };
    case "tag.addToContact":
      return {
        call: {
          method: "POST",
          path: "/contactTags",
          body: {
            contactTag: {
              contact: need(config.tagContactId, "tagContactId", op),
              tag: need(config.tagId, "tagId", op),
            },
          },
        },
      };
    case "tag.removeFromContact": {
      const contactTagId = need(config.contactTagId, "contactTagId", op);
      return {
        call: {
          method: "DELETE",
          path: `/contactTags/${encodeURIComponent(contactTagId)}`,
        },
        deletedId: contactTagId,
      };
    }

    case "list.getMany":
      return {
        call: { method: "GET", path: "/lists" },
        list: { itemsKey: "lists" },
      };
    case "list.get":
      return {
        call: { method: "GET", path: `/lists/${id(config.listId, "listId", op)}` },
      };
    case "list.addContact":
    case "list.updateContactStatus":
      return {
        call: {
          method: "POST",
          path: "/contactLists",
          body: {
            contactList: {
              list: need(config.listId, "listId", op),
              contact: need(config.listContactId, "listContactId", op),
              status: Number(config.listStatus),
            },
          },
        },
      };
  }

  throw new Error(`Unknown ActiveCampaign operation "${op}"`);
}
