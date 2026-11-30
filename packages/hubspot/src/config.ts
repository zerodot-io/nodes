// SPDX-License-Identifier: AGPL-3.0-only
import type { LoadOptionsField } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  COMPANY_CREATE_FIELDS,
  COMPANY_UPDATE_FIELDS,
  CONTACT_FIELDS,
  DEAL_CREATE_FIELDS,
  DEAL_UPDATE_FIELDS,
  type FieldSpec,
  TICKET_CREATE_FIELDS,
  TICKET_UPDATE_FIELDS,
} from "./fields";

// Resource and operation names follow the HubSpot node.

export const RESOURCES = [
  "company",
  "contact",
  "contactList",
  "deal",
  "engagement",
  "ticket",
] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  company: [
    "create",
    "delete",
    "get",
    "getAll",
    "getRecentlyCreatedUpdated",
    "searchByDomain",
    "update",
  ],
  contact: ["upsert", "delete", "get", "getAll", "getRecentlyCreatedUpdated", "search"],
  contactList: ["add", "remove"],
  deal: ["create", "delete", "get", "getAll", "getRecentlyCreatedUpdated", "search", "update"],
  engagement: ["create", "delete", "get", "getAll"],
  ticket: ["create", "delete", "get", "getAll", "update"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const AUTHENTICATIONS = ["appToken", "oAuth2"] as const;
export const ENGAGEMENT_TYPES = ["call", "email", "meeting", "task"] as const;
export const PROPERTY_MODES = ["valueAndHistory", "valueOnly"] as const;
export const SEARCH_OPERATORS = [
  "CONTAINS_TOKEN",
  "EQ",
  "GT",
  "GTE",
  "HAS_PROPERTY",
  "LT",
  "LTE",
  "NEQ",
  "NOT_HAS_PROPERTY",
] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const ISO_HINT = "A date and time as ISO 8601, such as 2025-01-31T10:00:00Z";

/** The meta of a field with options from HubSpot. */
type Loader = LoadOptionsField;
const load = (
  name: string,
  dependsOn?: string[],
  searchable?: boolean,
  urlPattern?: string,
): Loader => ({
  loadOptions: name,
  ...(dependsOn ? { dependsOn } : {}),
  ...(searchable ? { searchable } : {}),
  ...(urlPattern ? { urlPattern } : {}),
});

const CONTACT_LOADERS: Record<string, Loader> = {
  contactOwner: load("owners"),
  leadStatus: load("contactLeadStatuses"),
  processingContactData: load("contactLegalBasis"),
  lifeCycleStage: load("contactLifecycleStages"),
  numberOfEmployees: load("contactEmployees"),
  originalSource: load("contactOriginalSources"),
  prefferedLanguage: load("contactLanguages"),
  status: load("contactStatuses"),
};
const COMPANY_LOADERS: Record<string, Loader> = {
  companyOwner: load("owners"),
  industry: load("companyIndustries"),
  leadStatus: load("companyLeadStatuses"),
  lifecycleStatus: load("companyLifecycleStages"),
  originalSourceType: load("companySourceTypes"),
  targetAccount: load("companyTargetAccounts"),
  type: load("companyTypes"),
  webTechnologies: load("companyWebTechnologies"),
};
const DEAL_CREATE_LOADERS: Record<string, Loader> = {
  dealOwner: load("owners"),
  dealType: load("dealTypes"),
  pipeline: load("dealPipelines"),
};
const DEAL_UPDATE_LOADERS: Record<string, Loader> = {
  dealOwner: load("owners"),
  dealType: load("dealTypes"),
  stage: load("dealStages"),
};
const TICKET_CREATE_LOADERS: Record<string, Loader> = {
  category: load("ticketCategories"),
  priority: load("ticketPriorities"),
  resolution: load("ticketResolutions"),
  source: load("ticketSources"),
  ticketOwnerId: load("owners"),
};
const TICKET_UPDATE_LOADERS: Record<string, Loader> = {
  ...TICKET_CREATE_LOADERS,
  pipelineId: load("ticketPipelines"),
  stageId: load("ticketStages", [".pipelineId"]),
};

/** The zod type of one field of an object. */
function fieldSchema(spec: FieldSpec, loader?: Loader): z.ZodType {
  let schema: z.ZodType;
  const meta: Record<string, unknown> = { title: spec.title };
  if (loader) Object.assign(meta, loader);
  if (spec.description) meta.description = spec.description;
  switch (spec.kind) {
    case "number":
    case "numberText":
      schema = z.number();
      break;
    case "boolean":
      schema = z.boolean();
      break;
    case "enum":
    case "multi": {
      const values = [...new Set((spec.options ?? []).map(([value]) => value))] as [
        string,
        ...string[],
      ];
      meta.labels = Object.fromEntries(
        (spec.options ?? []).map(([value, label]) => [value, label]),
      );
      schema = spec.kind === "enum" ? z.enum(values) : z.array(z.enum(values));
      break;
    }
    default:
      schema = z.string();
  }
  return schema.meta(meta);
}

/** An object with one optional key for each field. */
const collectionOf = (
  specs: readonly FieldSpec[],
  extra: Record<string, z.ZodType> = {},
  loaders: Record<string, Loader> = {},
) =>
  z
    .object({
      ...Object.fromEntries(specs.map((spec) => [spec.key, fieldSchema(spec, loaders[spec.key])])),
      ...extra,
    })
    .partial();

const customProperties = z.record(z.string(), z.unknown()).meta({
  ui: "fields",
  title: "Custom Properties",
  description: "The name is the internal name of the property. The value is the new value",
});

const propertyList = (title: string, description: string, loadOptions: string) =>
  z.array(z.string()).meta({ title, description, ...load(loadOptions) });

const propertyMode = z.enum(PROPERTY_MODES).meta({
  title: "Include",
  description:
    "Get the current value of a property, or the value and all the old values of the property",
  labels: { valueAndHistory: "Value And History", valueOnly: "Value Only" },
});

const sinceField = z.string().meta({ title: "Since", description: ISO_HINT });

const filterItem = z.object({
  propertyName: z.string().meta({
    ...load("searchProperties", ["resource"]),
    title: "Property Name",
    description: "The internal name of the property, such as email",
  }),
  operator: z
    .enum(SEARCH_OPERATORS)
    .default("EQ")
    .meta({
      labels: {
        CONTAINS_TOKEN: "Contains Exactly",
        EQ: "Equal",
        GT: "Greater Than",
        GTE: "Greater Than Or Equal",
        HAS_PROPERTY: "Is Known",
        LT: "Less Than",
        LTE: "Less Than Or Equal",
        NEQ: "Not Equal",
        NOT_HAS_PROPERTY: "Is Unknown",
      },
      hints: {
        GT: "For number properties",
        GTE: "For number properties",
        LT: "For number properties",
        LTE: "For number properties",
      },
    }),
  value: z.string().optional().meta({
    description: "Not used with Is Known and Is Unknown",
  }),
});

const filterGroup = z.object({
  filters: z.array(filterItem).default([]).meta({
    title: "Filters",
    description:
      "Use filters to limit the results to the CRM objects with matching property values. The filters of one group use AND",
  }),
});

const searchOptions = z
  .object({
    direction: z.enum(["ASCENDING", "DESCENDING"]).meta({
      title: "Sort Order",
      description: "The direction of the sort. The default is Descending",
      labels: { ASCENDING: "Ascending", DESCENDING: "Descending" },
    }),
    properties: propertyList(
      "Field Names",
      "The properties to include in the results, such as firstname",
      "searchProperties",
    ).meta({ dependsOn: ["resource"] }),
    query: z.string().meta({
      description: "A text search against all property values of the object type",
    }),
    sortBy: z.string().meta({
      ...load("searchProperties", ["resource"]),
      title: "Sort By",
      description: "The internal name of the property to sort by. The default is createdate",
    }),
  })
  .partial();

/** A list of IDs. A text with commas between (the old shape) still works. */
const idList = (title: string, description: string, loadOptions: string) =>
  z
    .preprocess(
      (value) =>
        typeof value === "string"
          ? value
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean)
          : value,
      z.array(z.string()),
    )
    .optional()
    .meta({ title, description, ...load(loadOptions, undefined, true) });

const taskMetadata = z
  .object({
    body: z.string(),
    forObjectType: z.enum(["COMPANY", "CONTACT"]).meta({
      title: "For Object Type",
      labels: { COMPANY: "Company", CONTACT: "Contact" },
    }),
    status: z.enum(["COMPLETED", "DEFERRED", "IN_PROGRESS", "NOT_STARTED", "WAITING"]).meta({
      labels: {
        COMPLETED: "Completed",
        DEFERRED: "Deferred",
        IN_PROGRESS: "In Progress",
        NOT_STARTED: "Not Started",
        WAITING: "Waiting",
      },
    }),
    subject: z.string(),
  })
  .partial();

const emailMetadata = z
  .object({
    bcc: z.string().meta({ title: "BCC", description: "Email addresses with commas between" }),
    cc: z.string().meta({ title: "CC", description: "Email addresses with commas between" }),
    fromEmail: z.string().meta({ title: "From Email" }),
    firstName: z.string().meta({ title: "From First Name" }),
    lastName: z.string().meta({ title: "From Last Name" }),
    html: z.string().meta({ title: "HTML" }),
    subject: z.string(),
    toEmail: z
      .string()
      .meta({ title: "To Emails", description: "Email addresses with commas between" }),
  })
  .partial();

const meetingMetadata = z
  .object({
    body: z.string(),
    endTime: z.string().meta({ title: "End Time", description: ISO_HINT }),
    internalMeetingNotes: z.string().meta({ title: "Internal Meeting Notes" }),
    startTime: z.string().meta({ title: "Start Time", description: ISO_HINT }),
    title: z.string(),
  })
  .partial();

const callMetadata = z
  .object({
    body: z.string(),
    durationMilliseconds: z.number().meta({ title: "Duration Milliseconds" }),
    fromNumber: z.string().meta({ title: "From Number" }),
    recordingUrl: z.string().meta({ title: "Recording URL" }),
    status: z
      .enum([
        "BUSY",
        "CALLING_CRM_USER",
        "CANCELED",
        "COMPLETED",
        "CONNECTING",
        "FAILED",
        "IN_PROGRESS",
        "NO_ANSWER",
        "QUEUED",
        "RINGING",
      ])
      .meta({
        labels: {
          BUSY: "Busy",
          CALLING_CRM_USER: "Calling CRM User",
          CANCELED: "Canceled",
          COMPLETED: "Completed",
          CONNECTING: "Connecting",
          FAILED: "Failed",
          IN_PROGRESS: "In Progress",
          NO_ANSWER: "No Answer",
          QUEUED: "Queued",
          RINGING: "Ringing",
        },
      }),
    toNumber: z.string().meta({ title: "To Number" }),
  })
  .partial();

const isList = on({
  contact: ["getAll", "getRecentlyCreatedUpdated", "search"],
  company: ["getAll", "getRecentlyCreatedUpdated", "searchByDomain"],
  deal: ["getAll", "getRecentlyCreatedUpdated", "search"],
  engagement: ["getAll"],
  ticket: ["getAll"],
});

const listCondition = (resource: Resource, operations: readonly string[]) => ({
  resource: [resource],
  operation: [...operations],
  returnAll: [false],
});

export const hubspotConfig = z
  .object({
    authentication: z
      .enum(AUTHENTICATIONS)
      .default("appToken")
      .meta({
        labels: { appToken: "Service Key", oAuth2: "OAuth2" },
        hints: {
          appToken: "A service key (private app token) of your HubSpot account",
          oAuth2: "Sign in with a HubSpot account",
        },
      }),
    resource: z
      .enum(RESOURCES)
      .default("contact")
      .meta({
        labels: {
          company: "Company",
          contact: "Contact",
          contactList: "Contact List",
          deal: "Deal",
          engagement: "Engagement",
          ticket: "Ticket",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("upsert")
      .meta({
        labels: {
          add: "Add",
          create: "Create",
          delete: "Delete",
          get: "Get",
          getAll: "Get Many",
          getRecentlyCreatedUpdated: "Get Recently Created/Updated",
          remove: "Remove",
          search: "Search",
          searchByDomain: "Search",
          update: "Update",
          upsert: "Create or Update",
        },
        hints: {
          add: "Add a contact to a list",
          create: "Create an object",
          delete: "Delete an object",
          get: "Get an object",
          getAll: "Get many objects",
          getRecentlyCreatedUpdated: "Get recently created or updated objects",
          remove: "Remove a contact from a list",
          search: "Search objects",
          searchByDomain: "Search companies by their website domain",
          update: "Update an object",
          upsert: "Create a contact, or update the contact if it exists",
        },
      }),

    // CONTACT
    email: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["contact"], operation: ["upsert"] },
          { resource: ["contactList"], operation: ["add"], by: ["email"] },
        ],
        description: "The email address of the contact",
        requiredWhenShown: true,
      }),
    contactFields: collectionOf(
      CONTACT_FIELDS,
      {
        associatedCompanyId: z.string().meta({
          ui: "collection",
          title: "Associated Company",
          description: "The company to link to the contact",
          ...load("companies", undefined, true),
        }),
        properties: propertyList(
          "Contact Properties to Include",
          "The properties to include in the result. Used when Simplify Output is off",
          "contactProperties",
        ),
        customProperties,
      },
      CONTACT_LOADERS,
    )
      .default({})
      .meta({ ...on({ contact: ["upsert"] }), title: "Contact Properties" }),
    upsertOptions: z
      .object({
        resolveData: z.boolean().meta({
          ui: "collection",
          title: "Simplify Output",
          description:
            "On: the result is the answer of the update. Off: the node gets the full profile of the contact",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ contact: ["upsert"] }), title: "Options" }),
    contactId: z
      .string()
      .optional()
      .meta({
        ...on({ contact: ["delete", "get"] }),
        ...load(
          "contacts",
          undefined,
          true,
          "hubspot\\.com/contacts/\\d+/(?:record|objects)/0-1/(\\d+)",
        ),
        title: "Contact ID",
        description: "The ID of the contact. This is not the email, but a number such as 1485",
        requiredWhenShown: true,
      }),
    contactOptions: z
      .object({
        formSubmissionMode: z.enum(["all", "none", "newest", "oldest"]).meta({
          ui: "collection",
          title: "Form Submission Mode",
          description: "Which form submissions to get",
          labels: { all: "All", none: "None", newest: "Newest", oldest: "Oldest" },
        }),
        listMemberships: z.boolean().meta({
          title: "Include List Memberships",
          description: "Get the current list memberships of the contact",
        }),
        properties: propertyList(
          "Contact Properties to Include",
          "The properties to include in the results. By default the results have only the contact ID",
          "contactProperties",
        ),
        propertyMode,
      })
      .partial()
      .default({})
      .meta({
        ...on({ contact: ["get", "getAll", "getRecentlyCreatedUpdated"] }),
        title: "Options",
      }),
    filterGroups: z
      .array(filterGroup)
      .default([])
      .meta({
        ...on({ contact: ["search"], deal: ["search"] }),
        title: "Filter Groups",
        description:
          "Groups combine with OR. HubSpot allows 3 groups at most. The filters of one group combine with AND",
      }),
    searchOptions: searchOptions.default({}).meta({
      ui: "collection",
      ...on({ contact: ["search"], deal: ["search"] }),
      title: "Options",
    }),

    // CONTACT LIST
    by: z
      .enum(["id", "email"])
      .default("email")
      .meta({
        showWhen: { resource: ["contactList"], operation: ["add"] },
        title: "By",
        labels: { id: "Contact ID", email: "Email" },
      }),
    id: z
      .number()
      .optional()
      .meta({
        showWhen: [
          { resource: ["contactList"], operation: ["add"], by: ["id"] },
          { resource: ["contactList"], operation: ["remove"] },
        ],
        title: "Contact ID",
        description: "The ID of the contact to add or to remove",
        requiredWhenShown: true,
      }),
    listId: z
      .number()
      .optional()
      .meta({
        ...on({ contactList: ["add", "remove"] }),
        ...load("contactLists", undefined, true),
        title: "List ID",
        description:
          "The ID of the list, as HubSpot shows it (the ILS list ID). HubSpot allows only static lists",
        requiredWhenShown: true,
      }),

    // COMPANY
    name: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["company"], operation: ["create"] },
        requiredWhenShown: true,
      }),
    companyFields: collectionOf(COMPANY_CREATE_FIELDS, { customProperties }, COMPANY_LOADERS)
      .default({})
      .meta({ ui: "collection", ...on({ company: ["create"] }), title: "Company Properties" }),
    companyId: z
      .string()
      .optional()
      .meta({
        ...on({ company: ["delete", "get", "update"] }),
        ...load(
          "companies",
          undefined,
          true,
          "hubspot\\.com/contacts/\\d+/(?:record|objects)/0-2/(\\d+)",
        ),
        title: "Company ID",
        requiredWhenShown: true,
      }),
    companyUpdateFields: collectionOf(COMPANY_UPDATE_FIELDS, { customProperties }, COMPANY_LOADERS)
      .default({})
      .meta({ ui: "collection", ...on({ company: ["update"] }), title: "Update Fields" }),
    companyGetOptions: z
      .object({
        includeMergeAudits: z.boolean().meta({
          ui: "collection",
          title: "Include Merge Audits",
          description: "Get the merge history if the company merged with another company record",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ company: ["get"] }), title: "Options" }),
    companyListOptions: z
      .object({
        includeMergeAudits: z.boolean().meta({
          ui: "collection",
          title: "Include Merge Audits",
          description: "Get the merge history if a company merged with another company record",
        }),
        properties: propertyList(
          "Companies Properties to Include",
          "The properties to include in the results",
          "companyProperties",
        ),
        propertyMode,
      })
      .partial()
      .default({})
      .meta({ ...on({ company: ["getAll"] }), title: "Options" }),
    companyRecentOptions: z
      .object({
        since: sinceField.meta({
          ui: "collection",
          description: `Only companies created or updated after this time. ${ISO_HINT}`,
        }),
        properties: propertyList(
          "Companies Properties to Include",
          "The properties to include in the results",
          "companyProperties",
        ),
        propertyMode,
      })
      .partial()
      .default({})
      .meta({ ...on({ company: ["getRecentlyCreatedUpdated"] }), title: "Options" }),
    domain: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["company"], operation: ["searchByDomain"] },
        description: "The website domain of the company, such as example.com",
        requiredWhenShown: true,
      }),
    domainOptions: z
      .object({
        properties: propertyList(
          "Company Properties to Include",
          "The properties to include in the results",
          "companyProperties",
        ),
      })
      .partial()
      .default({})
      .meta({ ui: "collection", ...on({ company: ["searchByDomain"] }), title: "Options" }),

    // DEAL
    stage: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["deal"], operation: ["create"] },
        ...load("dealStages"),
        title: "Deal Stage",
        description:
          "The ID of the deal stage. The deal needs a stage. See the CRM Pipelines API for stages",
        requiredWhenShown: true,
      }),
    dealFields: collectionOf(
      DEAL_CREATE_FIELDS,
      {
        associatedCompany: idList(
          "Associated Company IDs",
          "IDs of companies to link to the deal, with commas between",
          "companies",
        ),
        associatedVids: idList(
          "Associated Contact IDs",
          "IDs of contacts to link to the deal, with commas between",
          "contacts",
        ),
        customProperties,
      },
      DEAL_CREATE_LOADERS,
    )
      .default({})
      .meta({ ui: "collection", ...on({ deal: ["create"] }), title: "Deal Properties" }),
    dealId: z
      .string()
      .optional()
      .meta({
        ...on({ deal: ["delete", "get", "update"] }),
        ...load(
          "deals",
          undefined,
          true,
          "hubspot\\.com/contacts/\\d+/(?:record|objects)/0-3/(\\d+)",
        ),
        title: "Deal ID",
        requiredWhenShown: true,
      }),
    dealUpdateFields: collectionOf(DEAL_UPDATE_FIELDS, { customProperties }, DEAL_UPDATE_LOADERS)
      .default({})
      .meta({ ui: "collection", ...on({ deal: ["update"] }), title: "Update Fields" }),
    dealGetOptions: z
      .object({
        includePropertyVersions: z.boolean().meta({
          ui: "collection",
          title: "Include Property Versions",
          description:
            "By default you get only the latest version of a property. On: you get all old versions too",
        }),
        properties: propertyList(
          "Deal Properties to Include",
          "The properties to include in the results. By default the results have only the deal ID",
          "dealProperties",
        ),
        propertyMode,
      })
      .partial()
      .default({})
      .meta({ ...on({ deal: ["get"] }), title: "Filters" }),
    dealListOptions: z
      .object({
        includeAssociations: z.boolean().meta({
          ui: "collection",
          title: "Include Associations",
          description:
            "Include the IDs of the associated contacts and companies in the results. This also adds the num_associated_contacts property",
        }),
        properties: propertyList(
          "Deal Properties to Include",
          "The properties to include in the results. By default the results have only the deal ID",
          "dealProperties",
        ),
        propertiesWithHistory: propertyList(
          "Deal Properties with History to Include",
          "Works as Properties, but the results have the history of each property",
          "dealProperties",
        ),
      })
      .partial()
      .default({})
      .meta({ ...on({ deal: ["getAll"] }), title: "Options" }),
    dealRecentOptions: z
      .object({
        since: sinceField.meta({
          ui: "collection",
          description: `Only deals created after this time. ${ISO_HINT}`,
        }),
        includePropertyVersions: z.boolean().meta({
          title: "Include Property Versions",
          description:
            "By default you get only the latest version of a property. On: you get all old versions too",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ deal: ["getRecentlyCreatedUpdated"] }), title: "Options" }),

    // ENGAGEMENT
    type: z
      .enum(ENGAGEMENT_TYPES)
      .optional()
      .meta({
        ...on({ engagement: ["create", "delete", "get", "getAll"] }),
        description:
          "The type of the engagement. The CRM API keeps each type in its own object, so every operation needs it",
        labels: { call: "Call", email: "Email", meeting: "Meeting", task: "Task" },
        requiredWhenShown: true,
      }),
    dueDate: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["engagement"], operation: ["create"], type: ["task"] },
        description: `The due date of the task. ${ISO_HINT}`,
      }),
    taskMetadata: taskMetadata.default({}).meta({
      ui: "collection",
      showWhen: { resource: ["engagement"], operation: ["create"], type: ["task"] },
      title: "Metadata",
    }),
    emailMetadata: emailMetadata.default({}).meta({
      ui: "collection",
      showWhen: { resource: ["engagement"], operation: ["create"], type: ["email"] },
      title: "Metadata",
    }),
    meetingMetadata: meetingMetadata.default({}).meta({
      ui: "collection",
      showWhen: { resource: ["engagement"], operation: ["create"], type: ["meeting"] },
      title: "Metadata",
    }),
    callMetadata: callMetadata.default({}).meta({
      ui: "collection",
      showWhen: { resource: ["engagement"], operation: ["create"], type: ["call"] },
      title: "Metadata",
    }),
    associations: z
      .object({
        companyIds: z
          .string()
          .meta({ ui: "collection", title: "Company IDs", description: "IDs with commas between" }),
        contactIds: z
          .string()
          .meta({ title: "Contact IDs", description: "IDs with commas between" }),
        dealIds: z.string().meta({ title: "Deals IDs", description: "IDs with commas between" }),
        ownerId: z.number().meta({ title: "Owner ID" }),
        ticketIds: z.string().meta({ title: "Ticket IDs", description: "IDs with commas between" }),
      })
      .partial()
      .default({})
      .meta({
        showWhen: { resource: ["engagement"], operation: ["create"] },
        title: "Engagement Properties: Associations",
      }),
    engagementId: z
      .string()
      .optional()
      .meta({
        ...on({ engagement: ["delete", "get"] }),
        ...load("engagements", ["type"]),
        title: "Engagement ID",
        requiredWhenShown: true,
      }),

    // TICKET
    pipelineId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["ticket"], operation: ["create"] },
        ...load("ticketPipelines"),
        title: "Pipeline ID",
        description: "The ID of the pipeline of the ticket",
        requiredWhenShown: true,
      }),
    stageId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["ticket"], operation: ["create"] },
        ...load("ticketStages", [".pipelineId"]),
        title: "Stage ID",
        description: "The ID of the stage in the pipeline of the ticket",
        requiredWhenShown: true,
      }),
    ticketName: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["ticket"], operation: ["create"] },
        requiredWhenShown: true,
      }),
    ticketFields: collectionOf(
      TICKET_CREATE_FIELDS,
      {
        associatedCompanyIds: idList(
          "Company IDs",
          "IDs of companies to link to the ticket, with commas between",
          "companies",
        ),
        associatedContactIds: idList(
          "Contact IDs",
          "IDs of contacts to link to the ticket, with commas between",
          "contacts",
        ),
      },
      TICKET_CREATE_LOADERS,
    )
      .default({})
      .meta({ ui: "collection", ...on({ ticket: ["create"] }), title: "Ticket Properties" }),
    ticketId: z
      .string()
      .optional()
      .meta({
        ...on({ ticket: ["delete", "get", "update"] }),
        ...load(
          "tickets",
          undefined,
          true,
          "hubspot\\.com/contacts/\\d+/(?:record|objects)/0-5/(\\d+)",
        ),
        title: "Ticket ID",
        requiredWhenShown: true,
      }),
    ticketUpdateFields: collectionOf(
      TICKET_UPDATE_FIELDS,
      {
        associatedCompanyIds: idList(
          "Company IDs",
          "IDs of companies to link to the ticket, with commas between",
          "companies",
        ),
        associatedContactIds: idList(
          "Contact IDs",
          "IDs of contacts to link to the ticket, with commas between",
          "contacts",
        ),
      },
      TICKET_UPDATE_LOADERS,
    )
      .default({})
      .meta({ ui: "collection", ...on({ ticket: ["update"] }), title: "Update Fields" }),
    ticketGetOptions: z
      .object({
        includeDeleted: z.boolean().meta({ ui: "collection", title: "Include Deleted" }),
        properties: propertyList(
          "Ticket Properties to Include",
          "The properties to include in the results",
          "ticketProperties",
        ),
        propertiesWithHistory: propertyList(
          "Properties With History",
          "Works as Properties, but the results have the history of each property",
          "ticketProperties",
        ),
      })
      .partial()
      .default({})
      .meta({ ...on({ ticket: ["get"] }), title: "Options" }),
    ticketListOptions: z
      .object({
        properties: propertyList(
          "Ticket Properties to Include",
          "The properties to include in the results",
          "ticketProperties",
        ),
        propertiesWithHistory: propertyList(
          "Properties With History",
          "Works as Properties, but the results have the history of each property",
          "ticketProperties",
        ),
      })
      .partial()
      .default({})
      .meta({ ui: "collection", ...on({ ticket: ["getAll"] }), title: "Options" }),

    returnAll: z.boolean().default(false).meta(isList),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(100)
      .meta({
        showWhen: [
          listCondition("contact", ["getAll", "getRecentlyCreatedUpdated", "search"]),
          listCondition("company", ["getAll", "getRecentlyCreatedUpdated", "searchByDomain"]),
          listCondition("deal", ["getAll", "getRecentlyCreatedUpdated", "search"]),
          listCondition("engagement", ["getAll"]),
          listCondition("ticket", ["getAll"]),
        ],
        description: "Max number of results to return",
      }),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
  })
  .superRefine((config, context) => {
    const operations: readonly string[] = OPERATIONS_OF[config.resource];
    if (!operations.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}"`,
      });
    }
  });

export type HubspotConfig = z.output<typeof hubspotConfig>;
