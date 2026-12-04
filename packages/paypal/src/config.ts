// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["order", "invoice", "payout"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  order: ["create", "get", "capture"],
  invoice: ["createDraft", "send", "get", "list"],
  payout: ["createBatch", "getBatch", "getItem"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const INTENTS = ["CAPTURE", "AUTHORIZE"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

export const paypalConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("order")
      .meta({
        labels: {
          order: "Order",
          invoice: "Invoice",
          payout: "Payout",
        },
        hints: {
          order: "Create, get, or capture checkout orders",
          invoice: "Create, send, get, or list invoices",
          payout: "Create and inspect payout batches and items",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          get: "Get",
          capture: "Capture",
          createDraft: "Create Draft",
          send: "Send",
          list: "List",
          createBatch: "Create Batch",
          getBatch: "Get Batch",
          getItem: "Get Item",
        },
        hints: {
          create: "Create a new order",
          get: "Get one object by ID",
          capture: "Capture an approved order",
          createDraft: "Create a draft invoice",
          send: "Send an invoice",
          list: "List invoices",
          createBatch: "Create a payout batch",
          getBatch: "Get a payout batch by ID",
          getItem: "Get a payout item by ID",
        },
      }),
    id: z
      .string()
      .optional()
      .meta({
        title: "ID",
        ...on({
          order: ["get", "capture"],
          invoice: ["send", "get"],
          payout: ["getBatch", "getItem"],
        }),
        description:
          "The object ID. For payouts, use a batch ID for Get Batch or an item ID for Get Item",
        requiredWhenShown: true,
      }),
    intent: z
      .enum(INTENTS)
      .default("CAPTURE")
      .meta({
        ...on({ order: ["create"] }),
        labels: { CAPTURE: "Capture", AUTHORIZE: "Authorize" },
        hints: {
          CAPTURE: "Capture payment immediately after approval",
          AUTHORIZE: "Authorize payment for later capture",
        },
      }),
    purchaseUnits: z
      .string()
      .optional()
      .meta({
        title: "Purchase Units",
        ...on({ order: ["create"] }),
        ui: "code",
        description:
          'JSON array of purchase units, for example [{"amount":{"currency_code":"USD","value":"10.00"}}]',
        requiredWhenShown: true,
      }),
    invoice: z
      .string()
      .optional()
      .meta({
        title: "Invoice",
        ...on({ invoice: ["createDraft"] }),
        ui: "code",
        description: "JSON invoice body for POST /v2/invoicing/invoices",
        requiredWhenShown: true,
      }),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on({ invoice: ["list"] }),
        description: "Page number to return",
      }),
    pageSize: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        title: "Page Size",
        ...on({ invoice: ["list"] }),
        description: "Number of invoices per page (1-100)",
      }),
    totalRequired: z
      .boolean()
      .optional()
      .meta({
        title: "Total Required",
        ...on({ invoice: ["list"] }),
        description: "Include the total count in the response",
      }),
    senderBatchHeader: z
      .string()
      .optional()
      .meta({
        title: "Sender Batch Header",
        ...on({ payout: ["createBatch"] }),
        ui: "code",
        description:
          'JSON sender batch header, for example {"sender_batch_id":"batch-1","email_subject":"You have a payout"}',
        requiredWhenShown: true,
      }),
    items: z
      .string()
      .optional()
      .meta({
        title: "Items",
        ...on({ payout: ["createBatch"] }),
        ui: "code",
        description:
          'JSON array of payout items, for example [{"recipient_type":"EMAIL","amount":{"value":"10.00","currency":"USD"},"receiver":"payee@example.com","sender_item_id":"item-1"}]',
        requiredWhenShown: true,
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

export type PaypalConfig = z.output<typeof paypalConfig>;
