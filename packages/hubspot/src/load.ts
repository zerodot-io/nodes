// SPDX-License-Identifier: AGPL-3.0-only
import type {
  LoadedOption,
  LoadOptionsContext,
  LoadOptionsResult,
  OptionsLoader,
} from "@zerodot/node-sdk";
import {
  type Call,
  callHubspot,
  HUBSPOT_DEVELOPER_CREDENTIAL,
  type HubspotAccess,
  hubspotAccess,
} from "./api";

const TIMEOUT_MS = 15_000;
const PAGE = 100;

const rec = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== ""
    ? value
    : typeof value === "number"
      ? String(value)
      : undefined;

/** The access of the credential. The trigger credential has an OAuth2 token for these calls. */
function accessOf(ctx: LoadOptionsContext): HubspotAccess {
  if (ctx.credential?.type === HUBSPOT_DEVELOPER_CREDENTIAL) {
    const token = text(ctx.credential.data.accessToken);
    if (!token) throw new Error("Connect the HubSpot developer credential to an account first");
    return { kind: "bearer", token };
  }
  return hubspotAccess(ctx.credential);
}

/** One call with the credential of the node. */
const send = (ctx: LoadOptionsContext, call: Call): Promise<unknown> =>
  callHubspot(accessOf(ctx), call, { signal: ctx.signal, timeoutMs: TIMEOUT_MS });

/** The position of the field in the config, such as `["ticketUpdateFields", "stageId"]`. */
const pathOf = (ctx: LoadOptionsContext): (string | number)[] | undefined =>
  (ctx as LoadOptionsContext & { path?: (string | number)[] }).path;

/**
 * The value of a field next to the one that loads (in the same object or list item). Without a
 * position, the key is read at the top of the config.
 */
export function siblingOf(ctx: LoadOptionsContext, key: string): unknown {
  const path = pathOf(ctx);
  let node: unknown = ctx.config;
  for (const step of [...(path ? path.slice(0, -1) : []), key]) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string | number, unknown>)[step];
  }
  return node;
}

/** The `after` cursor of the next page, or null. */
const nextOf = (answer: unknown): string | null =>
  text(rec(rec(rec(answer).paging).next).after) ?? null;

const byLabel = (a: LoadedOption, b: LoadedOption) => a.label.localeCompare(b.label);

/** The owners of the account. The label is the email address. */
const owners: OptionsLoader = async (ctx) => {
  const answer = await send(ctx, {
    method: "GET",
    path: "/crm/v3/owners",
    query: { limit: PAGE, after: ctx.cursor },
  });
  const options: LoadedOption[] = [];
  for (const item of arr(rec(answer).results)) {
    const owner = rec(item);
    const id = text(owner.id);
    if (id) options.push({ label: text(owner.email) ?? id, value: id });
  }
  return { options, nextCursor: nextOf(answer) };
};

type ObjectName = "companies" | "contacts" | "deals" | "tickets";

/**
 * The records of one object. With a search text, the search API looks for the text. The value
 * is the ID of the record.
 */
function objectLoader(
  object: ObjectName,
  properties: string[],
  toOption: (id: string, props: Record<string, unknown>) => LoadedOption,
): OptionsLoader {
  return async (ctx) => {
    const search = ctx.search?.trim();
    const answer = search
      ? await send(ctx, {
          method: "POST",
          path: `/crm/v3/objects/${object}/search`,
          body: {
            query: search,
            properties,
            limit: PAGE,
            ...(ctx.cursor ? { after: ctx.cursor } : {}),
          },
        })
      : await send(ctx, {
          method: "GET",
          path: `/crm/v3/objects/${object}`,
          query: { properties: properties.join(","), limit: PAGE, after: ctx.cursor },
        });
    const options: LoadedOption[] = [];
    for (const item of arr(rec(answer).results)) {
      const record = rec(item);
      const id = text(record.id);
      if (id) options.push(toOption(id, rec(record.properties)));
    }
    return { options, nextCursor: nextOf(answer) };
  };
}

const companies = objectLoader("companies", ["name"], (id, props) => ({
  label: text(props.name) ?? id,
  value: id,
}));

const contacts = objectLoader("contacts", ["firstname", "lastname", "email"], (id, props) => {
  const name = `${text(props.firstname) ?? ""} ${text(props.lastname) ?? ""}`.trim();
  return { label: name || text(props.email) || id, value: id, description: `Contact ID: ${id}` };
});

const deals = objectLoader("deals", ["dealname"], (id, props) => ({
  label: text(props.dealname) ?? id,
  value: id,
}));

const tickets = objectLoader("tickets", ["subject"], (id, props) => {
  const subject = text(props.subject);
  return { label: id, value: id, ...(subject ? { description: subject } : {}) };
});

const ACTIVITY_OBJECTS: Record<string, string> = {
  call: "calls",
  email: "emails",
  meeting: "meetings",
  task: "tasks",
};

/** The engagements of the type in the config. The label has the type and the ID. */
const engagements: OptionsLoader = async (ctx) => {
  const type = text(ctx.config.type);
  const object = type ? ACTIVITY_OBJECTS[type] : undefined;
  if (!type || !object) return [];
  const answer = await send(ctx, {
    method: "GET",
    path: `/crm/v3/objects/${object}`,
    query: { limit: PAGE, after: ctx.cursor },
  });
  const options: LoadedOption[] = [];
  for (const item of arr(rec(answer).results)) {
    const id = text(rec(item).id);
    if (id) options.push({ label: `${type}: ${id}`, value: id });
  }
  return { options, nextCursor: nextOf(answer) };
};

/** The static lists of contacts. Lists search of the CRM API. */
const contactLists: OptionsLoader = async (ctx) => {
  const offset = Number(ctx.cursor);
  const answer = rec(
    await send(ctx, {
      method: "POST",
      path: "/crm/v3/lists/search",
      body: {
        query: ctx.search?.trim() ?? "",
        processingTypes: ["MANUAL"],
        objectTypeId: "0-1",
        count: PAGE,
        ...(ctx.cursor && Number.isFinite(offset) ? { offset } : {}),
      },
    }),
  );
  const options: LoadedOption[] = [];
  for (const item of arr(answer.lists ?? answer.results)) {
    const list = rec(item);
    const id = text(list.listId);
    if (!id) continue;
    options.push({
      label: text(list.name) ?? id,
      value: /^\d+$/.test(id) ? Number(id) : id,
    });
  }
  const nextCursor =
    answer.hasMore === true && text(answer.offset) ? (text(answer.offset) ?? null) : nextOf(answer);
  return { options, nextCursor };
};

type PropertyObject = "contacts" | "companies" | "deals" | "tickets";

/** The properties of an object. The label is the label of the property, the value its name. */
function propertyLoader(object: PropertyObject | ((ctx: LoadOptionsContext) => PropertyObject)) {
  return (async (ctx) => {
    const name = typeof object === "function" ? object(ctx) : object;
    const answer = await send(ctx, {
      method: "GET",
      path: `/crm/v3/properties/${name}`,
      query: { limit: PAGE, after: ctx.cursor },
    });
    const options: LoadedOption[] = [];
    for (const item of arr(rec(answer).results)) {
      const property = rec(item);
      const id = text(property.name);
      if (id) options.push({ label: text(property.label) ?? id, value: id });
    }
    options.sort(byLabel);
    return { options, nextCursor: nextOf(answer) } satisfies LoadOptionsResult;
  }) satisfies OptionsLoader;
}

/** The options of one property, such as the lifecycle stages of a contact. */
function optionsOfProperty(object: PropertyObject, property: string): OptionsLoader {
  return async (ctx) => {
    const answer = await send(ctx, {
      method: "GET",
      path: `/crm/v3/properties/${object}/${encodeURIComponent(property)}`,
    });
    const options: LoadedOption[] = [];
    for (const item of arr(rec(answer).options)) {
      const option = rec(item);
      const value = text(option.value);
      if (value !== undefined) options.push({ label: text(option.label) ?? value, value });
    }
    return options;
  };
}

const pipelines = (object: "deals" | "tickets") => async (ctx: LoadOptionsContext) => {
  const answer = await send(ctx, { method: "GET", path: `/crm/v3/pipelines/${object}` });
  return arr(rec(answer).results).map(rec);
};

/** The deal stages of all pipelines. The label is `Pipeline > Stage`. */
const dealStages: OptionsLoader = async (ctx) => {
  const options: LoadedOption[] = [];
  for (const pipeline of await pipelines("deals")(ctx)) {
    for (const item of arr(pipeline.stages)) {
      const stage = rec(item);
      const id = text(stage.id);
      if (id) {
        options.push({
          label: `${text(pipeline.label) ?? text(pipeline.id)} > ${text(stage.label) ?? id}`,
          value: id,
        });
      }
    }
  }
  return options;
};

const pipelineOptions =
  (object: "deals" | "tickets"): OptionsLoader =>
  async (ctx) => {
    const options: LoadedOption[] = [];
    for (const pipeline of await pipelines(object)(ctx)) {
      const id = text(pipeline.id);
      if (id) options.push({ label: text(pipeline.label) ?? id, value: id });
    }
    return options;
  };

/** The stages of the ticket pipeline that the config names (on create or on update). */
const ticketStages: OptionsLoader = async (ctx) => {
  // On create the pipeline is at the top. On update it is next to the stage.
  const pipelineId = text(siblingOf(ctx, "pipelineId"));
  if (!pipelineId) return [];
  const options: LoadedOption[] = [];
  for (const pipeline of await pipelines("tickets")(ctx)) {
    if (text(pipeline.id) !== pipelineId) continue;
    for (const item of arr(pipeline.stages)) {
      const stage = rec(item);
      const id = text(stage.id);
      if (id) options.push({ label: text(stage.label) ?? id, value: id });
    }
  }
  return options;
};

const CONVERSATION_PROPERTIES: LoadedOption[] = [
  { label: "Assigned To", value: "assignedTo" },
  { label: "Is Archived", value: "isArchived" },
  { label: "Status", value: "status" },
];

/**
 * The property names for one row of the events of the trigger. The event name in the same row
 * says the object. A conversation has three fixed properties.
 */
const eventProperties: OptionsLoader = (ctx) => {
  const name = text(siblingOf(ctx, "name"));
  const object = name?.split(".")[0];
  if (object === "conversation") return CONVERSATION_PROPERTIES;
  const objects: Record<string, PropertyObject> = {
    contact: "contacts",
    company: "companies",
    deal: "deals",
    ticket: "tickets",
  };
  const found = object ? objects[object] : undefined;
  if (!name?.endsWith(".propertyChange") || !found) return [];
  return propertyLoader(found)(ctx);
};

/** The loaders of the HubSpot trigger. */
export const hubspotTriggerLoaders: Record<string, OptionsLoader> = { eventProperties };

/** The loaders of the HubSpot node. */
export const hubspotLoaders: Record<string, OptionsLoader> = {
  owners,
  companies,
  contacts,
  deals,
  tickets,
  engagements,
  contactLists,
  contactProperties: propertyLoader("contacts"),
  companyProperties: propertyLoader("companies"),
  dealProperties: propertyLoader("deals"),
  ticketProperties: propertyLoader("tickets"),
  // The search filters and the sort are shared by contacts and deals.
  searchProperties: propertyLoader((ctx) =>
    ctx.config.resource === "deal" ? "deals" : "contacts",
  ),
  contactLeadStatuses: optionsOfProperty("contacts", "hs_lead_status"),
  contactLegalBasis: optionsOfProperty("contacts", "hs_legal_basis"),
  contactLifecycleStages: optionsOfProperty("contacts", "lifecyclestage"),
  contactOriginalSources: optionsOfProperty("contacts", "hs_analytics_source"),
  contactLanguages: optionsOfProperty("contacts", "hs_language"),
  contactStatuses: optionsOfProperty("contacts", "hs_content_membership_status"),
  contactEmployees: optionsOfProperty("contacts", "numemployees"),
  companyIndustries: optionsOfProperty("companies", "industry"),
  companyLeadStatuses: optionsOfProperty("companies", "hs_lead_status"),
  companyLifecycleStages: optionsOfProperty("companies", "lifecyclestage"),
  companyTypes: optionsOfProperty("companies", "type"),
  companyTargetAccounts: optionsOfProperty("companies", "hs_target_account"),
  companySourceTypes: optionsOfProperty("companies", "hs_analytics_source"),
  companyWebTechnologies: optionsOfProperty("companies", "web_technologies"),
  dealTypes: optionsOfProperty("deals", "dealtype"),
  dealStages,
  dealPipelines: pipelineOptions("deals"),
  ticketCategories: optionsOfProperty("tickets", "hs_ticket_category"),
  ticketPriorities: optionsOfProperty("tickets", "hs_ticket_priority"),
  ticketResolutions: optionsOfProperty("tickets", "hs_resolution"),
  ticketSources: optionsOfProperty("tickets", "source_type"),
  ticketPipelines: pipelineOptions("tickets"),
  ticketStages,
};
