// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["card", "list", "board"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  card: ["create", "get", "update", "delete"],
  list: ["getAll"],
  board: ["getAll"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const trelloConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("card")
      .meta({
        labels: {
          card: "Card",
          list: "List",
          board: "Board",
        },
        hints: {
          card: "Create, get, update, or delete cards",
          list: "Get lists on a board",
          board: "Get boards for a member",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          update: "Update",
          delete: "Delete",
          getAll: "Get All",
        },
        hints: {
          create: "Create a card",
          get: "Get one item by ID",
          update: "Update a card",
          delete: "Delete a card",
          getAll: "Get all items",
        },
      }),
    cardId: z
      .string()
      .optional()
      .meta({
        ...on("card", "get", "update", "delete"),
        title: "Card ID",
        description: "The ID of the card",
        requiredWhenShown: true,
      }),
    listId: z
      .string()
      .optional()
      .meta({
        ...on("card", "create", "update"),
        title: "List ID",
        description:
          "The ID of the list. Required when creating a card; optional when moving a card",
      }),
    boardId: z
      .string()
      .optional()
      .meta({
        ...on("list", "getAll"),
        title: "Board ID",
        description: "The ID of the board",
        requiredWhenShown: true,
      }),
    member: z
      .string()
      .default("me")
      .meta({
        ...on("board", "getAll"),
        title: "Member",
        description: 'The member ID or username. Use "me" for the authenticated member',
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("card", "create", "update"),
        title: "Name",
        description: "The card name",
      }),
    desc: z
      .string()
      .optional()
      .meta({
        ...on("card", "create", "update"),
        ui: "textarea",
        title: "Description",
        description: "The card description",
      }),
    closed: z
      .boolean()
      .optional()
      .meta({
        ...on("card", "update"),
        title: "Closed",
        description: "Whether the card is archived (closed)",
      }),
    due: z
      .string()
      .optional()
      .meta({
        ...on("card", "create", "update"),
        title: "Due Date",
        description: "The card due date as an ISO 8601 string",
      }),
    filter: z
      .enum(["open", "closed", "all"])
      .default("open")
      .meta({
        ...on("list", "getAll"),
        title: "Filter",
        description: "Which lists to return",
        labels: {
          open: "Open",
          closed: "Closed",
          all: "All",
        },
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
    if (config.resource === "card" && config.operation === "create") {
      if (!config.listId?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["listId"],
          message: "Card create needs a list ID",
        });
      }
      if (!config.name?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["name"],
          message: "Card create needs a name",
        });
      }
    }
  });

export type TrelloConfig = z.output<typeof trelloConfig>;
