// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["deal", "person", "organization", "activity", "note", "lead"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  deal: ["create", "get", "getMany", "update", "delete", "search"],
  person: ["create", "get", "getMany", "update", "delete", "search"],
  organization: ["create", "get", "getMany", "update", "delete", "search"],
  activity: ["create", "get", "getMany", "update", "delete"],
  note: ["create", "get", "getMany", "update", "delete"],
  lead: ["create", "get", "getMany", "update", "delete", "search"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const SEARCH_RESOURCES = ["deal", "person", "organization", "lead"] as const;
const V2_LIST_RESOURCES = ["deal", "person", "organization", "activity"] as const;
const V1_LIST_RESOURCES = ["note", "lead"] as const;
const ID_RESOURCES = ["deal", "person", "organization", "activity", "note", "lead"] as const;

/** Show a field for these operations of these resources. */
const on = (resources: Resource | readonly Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

const idField = z.union([z.string(), z.number()]).optional();

export const pipedriveConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("deal")
      .meta({
        labels: {
          deal: "Deal",
          person: "Person",
          organization: "Organization",
          activity: "Activity",
          note: "Note",
          lead: "Lead",
        },
        hints: {
          deal: "Manage deals in Pipedrive",
          person: "Manage persons in Pipedrive",
          organization: "Manage organizations in Pipedrive",
          activity: "Manage activities in Pipedrive",
          note: "Manage notes in Pipedrive",
          lead: "Manage leads in Pipedrive",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMany")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          getMany: "Get Many",
          update: "Update",
          delete: "Delete",
          search: "Search",
        },
        hints: {
          create: "Create a record",
          get: "Get a record by ID",
          getMany: "List records",
          update: "Update a record",
          delete: "Delete a record",
          search: "Search records by term",
        },
      }),
    id: idField.meta({
      showWhen: [{ resource: [...ID_RESOURCES], operation: ["get", "update", "delete"] }],
      title: "ID",
      description: "The record ID. Leads use UUID strings; other resources use numeric IDs",
      requiredWhenShown: true,
    }),
    term: z
      .string()
      .optional()
      .meta({
        ...on([...SEARCH_RESOURCES], "search"),
        title: "Search Term",
        description: "The term to search for",
        requiredWhenShown: true,
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        showWhen: [{ resource: [...ID_RESOURCES], operation: ["getMany"] }],
        title: "Return All",
        description: "Return all results, or only up to the limit",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(500)
      .default(100)
      .meta({
        showWhen: [
          { resource: [...ID_RESOURCES], operation: ["getMany"], returnAll: [false] },
          { resource: [...SEARCH_RESOURCES], operation: ["search"] },
        ],
        title: "Limit",
        description: "Number of results to return. Search allows up to 100",
      }),
    cursor: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: [...V2_LIST_RESOURCES], operation: ["getMany"], returnAll: [false] },
        ],
        title: "Cursor",
        description: "Pagination cursor from a previous response",
      }),
    start: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        showWhen: [
          { resource: [...V1_LIST_RESOURCES], operation: ["getMany"], returnAll: [false] },
        ],
        title: "Start",
        description: "Pagination offset from a previous response",
      }),

    // Deal fields
    title: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["deal"], operation: ["create", "update"] },
          { resource: ["lead"], operation: ["create", "update"] },
        ],
        title: "Title",
        description: "The title. Required when creating a deal or lead",
        requiredWhen: [{ resource: ["deal", "lead"], operation: ["create"] }],
      }),
    value: z
      .number()
      .optional()
      .meta({
        ...on("deal", "create", "update"),
        title: "Value",
        description: "The deal value",
      }),
    currency: z
      .string()
      .optional()
      .meta({
        ...on("deal", "create", "update"),
        title: "Currency",
        description: "The deal currency code, for example USD",
      }),
    status: z
      .enum(["open", "won", "lost", "deleted"])
      .optional()
      .meta({
        showWhen: [
          { resource: ["deal"], operation: ["update"] },
          { resource: ["deal"], operation: ["getMany"] },
        ],
        title: "Status",
        description: "The deal status",
        labels: { open: "Open", won: "Won", lost: "Lost", deleted: "Deleted" },
      }),
    stageId: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: [{ resource: ["deal"], operation: ["create", "update", "getMany"] }],
        title: "Stage ID",
        description: "The pipeline stage ID",
      }),
    pipelineId: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: [{ resource: ["deal"], operation: ["create", "update", "getMany"] }],
        title: "Pipeline ID",
        description: "The pipeline ID",
      }),
    personId: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: [
          { resource: ["deal", "activity", "note"], operation: ["create", "update", "getMany"] },
          { resource: ["lead"], operation: ["create", "update", "getMany"] },
        ],
        title: "Person ID",
        description: "The associated person ID",
      }),
    orgId: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: [
          {
            resource: ["deal", "person", "activity", "note"],
            operation: ["create", "update", "getMany"],
          },
        ],
        title: "Organization ID",
        description: "The associated organization ID",
      }),
    ownerId: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: [
          {
            resource: ["deal", "person", "organization", "activity", "lead"],
            operation: ["create", "update", "getMany"],
          },
        ],
        title: "Owner ID",
        description: "The owner user ID",
      }),
    expectedCloseDate: z
      .string()
      .optional()
      .meta({
        showWhen: [{ resource: ["deal", "lead"], operation: ["create", "update"] }],
        title: "Expected Close Date",
        description: "The expected close date in YYYY-MM-DD format",
      }),

    // Person fields
    name: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["person"], operation: ["create", "update"] },
          { resource: ["organization"], operation: ["create", "update"] },
        ],
        title: "Name",
        description: "The name. Required when creating a person or organization",
        requiredWhen: [{ resource: ["person", "organization"], operation: ["create"] }],
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on("person", "create", "update"),
        title: "Email",
        description: "The primary email address",
      }),
    phone: z
      .string()
      .optional()
      .meta({
        ...on("person", "create", "update"),
        title: "Phone",
        description: "The primary phone number",
      }),

    // Activity fields
    subject: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create", "update"),
        title: "Subject",
        description: "The activity subject. Required when creating an activity",
        requiredWhen: { resource: ["activity"], operation: ["create"] },
      }),
    activityType: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create", "update"),
        title: "Type",
        description: "The activity type, for example call or meeting",
      }),
    dueDate: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create", "update"),
        title: "Due Date",
        description: "The due date in YYYY-MM-DD format",
      }),
    dueTime: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create", "update"),
        title: "Due Time",
        description: "The due time in HH:MM format",
      }),
    duration: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create", "update"),
        title: "Duration",
        description: "The duration in HH:MM format",
      }),
    done: z
      .boolean()
      .optional()
      .meta({
        ...on("activity", "create", "update"),
        title: "Done",
        description: "Whether the activity is done",
      }),
    dealId: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: [{ resource: ["activity", "note"], operation: ["create", "update", "getMany"] }],
        title: "Deal ID",
        description: "The associated deal ID",
      }),
    leadId: z
      .string()
      .optional()
      .meta({
        showWhen: [{ resource: ["activity", "note"], operation: ["create", "update", "getMany"] }],
        title: "Lead ID",
        description: "The associated lead UUID",
      }),
    note: z
      .string()
      .optional()
      .meta({
        ...on("activity", "create", "update"),
        title: "Note",
        description: "Note text for the activity",
      }),

    // Note fields
    content: z
      .string()
      .optional()
      .meta({
        ...on("note", "create", "update"),
        title: "Content",
        description: "The note content. Required when creating a note",
        requiredWhen: { resource: ["note"], operation: ["create"] },
      }),
    userId: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: [{ resource: ["note"], operation: ["create", "update", "getMany"] }],
        title: "User ID",
        description: "The user ID who owns the note",
      }),
    pinnedToDealFlag: z
      .boolean()
      .optional()
      .meta({
        ...on("note", "create", "update"),
        title: "Pinned To Deal",
        description: "Pin the note to the deal",
      }),
    pinnedToPersonFlag: z
      .boolean()
      .optional()
      .meta({
        ...on("note", "create", "update"),
        title: "Pinned To Person",
        description: "Pin the note to the person",
      }),
    pinnedToOrganizationFlag: z
      .boolean()
      .optional()
      .meta({
        ...on("note", "create", "update"),
        title: "Pinned To Organization",
        description: "Pin the note to the organization",
      }),
    pinnedToLeadFlag: z
      .boolean()
      .optional()
      .meta({
        ...on("note", "create", "update"),
        title: "Pinned To Lead",
        description: "Pin the note to the lead",
      }),

    // Lead fields
    organizationId: z
      .number()
      .int()
      .optional()
      .meta({
        showWhen: [{ resource: ["lead"], operation: ["create", "update", "getMany"] }],
        title: "Organization ID",
        description: "The associated organization ID",
      }),
    valueAmount: z
      .number()
      .optional()
      .meta({
        ...on("lead", "create", "update"),
        title: "Value Amount",
        description: "The lead value amount",
      }),
    valueCurrency: z
      .string()
      .optional()
      .meta({
        ...on("lead", "create", "update"),
        title: "Value Currency",
        description: "The lead value currency code, for example USD",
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

    const op = `${config.resource}.${config.operation}`;
    const needId = ["get", "update", "delete"].includes(config.operation);
    if (needId && (config.id === undefined || String(config.id).trim() === "")) {
      context.addIssue({ code: "custom", path: ["id"], message: `Pipedrive ${op} needs "id"` });
    }

    if (config.operation === "search" && !config.term?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["term"],
        message: `Pipedrive ${op} needs "term"`,
      });
    }

    if (op === "deal.create" && !config.title?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["title"],
        message: `Pipedrive ${op} needs "title"`,
      });
    }
    if (op === "lead.create" && !config.title?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["title"],
        message: `Pipedrive ${op} needs "title"`,
      });
    }
    if (op === "person.create" && !config.name?.trim()) {
      context.addIssue({ code: "custom", path: ["name"], message: `Pipedrive ${op} needs "name"` });
    }
    if (op === "organization.create" && !config.name?.trim()) {
      context.addIssue({ code: "custom", path: ["name"], message: `Pipedrive ${op} needs "name"` });
    }
    if (op === "activity.create" && !config.subject?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["subject"],
        message: `Pipedrive ${op} needs "subject"`,
      });
    }
    if (op === "note.create") {
      if (!config.content?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["content"],
          message: `Pipedrive ${op} needs "content"`,
        });
      }
      const hasTarget =
        config.leadId?.trim() ||
        config.personId !== undefined ||
        config.orgId !== undefined ||
        config.dealId !== undefined;
      if (!hasTarget) {
        context.addIssue({
          code: "custom",
          path: ["content"],
          message: `Pipedrive ${op} needs at least one of leadId, personId, orgId, or dealId`,
        });
      }
    }
    if (op === "lead.create") {
      if (config.personId === undefined && config.organizationId === undefined) {
        context.addIssue({
          code: "custom",
          path: ["personId"],
          message: `Pipedrive ${op} needs personId or organizationId`,
        });
      }
    }
  });

export type PipedriveConfig = z.output<typeof pipedriveConfig>;
