// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["pin", "board", "user"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  pin: ["create", "get", "delete"],
  board: ["list", "get"],
  user: ["getMe"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const pinterestConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("pin")
      .meta({
        labels: {
          pin: "Pin",
          board: "Board",
          user: "User",
        },
        hints: {
          pin: "Create, get, or delete pins",
          board: "List or get boards",
          user: "Get profile data",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          delete: "Delete",
          list: "List",
          getMe: "Get Current User",
        },
        hints: {
          create: "Create a pin",
          get: "Get one item by ID",
          delete: "Delete a pin",
          list: "List boards",
          getMe: "Get the authenticated user's account",
        },
      }),
    boardId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["pin"], operation: ["create"] },
          { resource: ["board"], operation: ["get"] },
        ],
        title: "Board ID",
        description: "The ID of the board",
        requiredWhenShown: true,
      }),
    pinId: z
      .string()
      .optional()
      .meta({
        ...on("pin", "get", "delete"),
        title: "Pin ID",
        description: "The ID of the pin",
        requiredWhenShown: true,
      }),
    imageUrl: z
      .string()
      .optional()
      .meta({
        ...on("pin", "create"),
        title: "Image URL",
        description: "Public URL of the image to pin",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("pin", "create"),
        title: "Title",
        description: "The pin title",
      }),
    description: z
      .string()
      .optional()
      .meta({
        ...on("pin", "create"),
        ui: "textarea",
        title: "Description",
        description: "The pin description",
      }),
    link: z
      .string()
      .optional()
      .meta({
        ...on("pin", "create"),
        title: "Link",
        description: "Destination URL when the pin is clicked",
      }),
    altText: z
      .string()
      .optional()
      .meta({
        ...on("pin", "create"),
        title: "Alt Text",
        description: "Alternative text for the pin image",
      }),
    pageSize: z
      .number()
      .int()
      .min(1)
      .max(250)
      .default(25)
      .meta({
        ...on("board", "list"),
        title: "Page Size",
        description: "Number of boards per page (1-250)",
      }),
    bookmark: z
      .string()
      .optional()
      .meta({
        ...on("board", "list"),
        title: "Bookmark",
        description: "Pagination bookmark from a previous response",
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

export type PinterestConfig = z.output<typeof pinterestConfig>;
