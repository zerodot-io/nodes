// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["payment", "order", "refund", "customer", "invoice"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  payment: ["capture", "get", "getMany"],
  order: ["create", "get", "getMany"],
  refund: ["create", "get", "getMany"],
  customer: ["create", "get", "getMany"],
  invoice: ["create", "get", "getMany", "issue", "cancel"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

const notesSchema = z.record(z.string(), z.string()).optional();

const lineItemSchema = z.object({
  name: z.string().min(1).meta({ title: "Name", description: "Line item name" }),
  amount: z.number().int().min(0).meta({
    title: "Amount",
    description: "Line item amount in the smallest currency unit",
  }),
  quantity: z.number().int().min(1).default(1).meta({
    title: "Quantity",
    description: "Line item quantity",
  }),
  description: z.string().optional().meta({
    title: "Description",
    description: "Line item description",
  }),
});

export const razorpayConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("payment")
      .meta({
        labels: {
          payment: "Payment",
          order: "Order",
          refund: "Refund",
          customer: "Customer",
          invoice: "Invoice",
        },
        hints: {
          payment: "Capture and retrieve payments",
          order: "Create and retrieve orders",
          refund: "Create and retrieve refunds",
          customer: "Create and retrieve customers",
          invoice: "Create, issue, cancel, and retrieve invoices",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMany")
      .meta({
        labels: {
          capture: "Capture",
          get: "Get",
          getMany: "Get Many",
          create: "Create",
          issue: "Issue",
          cancel: "Cancel",
        },
        hints: {
          capture: "Capture an authorized payment",
          get: "Get a record by ID",
          getMany: "List records",
          create: "Create a record",
          issue: "Issue an invoice",
          cancel: "Cancel an invoice",
        },
      }),
    paymentId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["payment"], operation: ["capture", "get"] },
          { resource: ["refund"], operation: ["create"] },
        ],
        title: "Payment ID",
        description: "The Razorpay payment ID",
        requiredWhenShown: true,
      }),
    orderId: z
      .string()
      .optional()
      .meta({
        ...on("order", "get"),
        title: "Order ID",
        description: "The Razorpay order ID",
        requiredWhenShown: true,
      }),
    refundId: z
      .string()
      .optional()
      .meta({
        ...on("refund", "get"),
        title: "Refund ID",
        description: "The Razorpay refund ID",
        requiredWhenShown: true,
      }),
    customerId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["customer"], operation: ["get"] },
          { resource: ["invoice"], operation: ["create"] },
        ],
        title: "Customer ID",
        description:
          "The Razorpay customer ID. Required for customer get; for invoice create, provide this or customer details",
      }),
    invoiceId: z
      .string()
      .optional()
      .meta({
        ...on("invoice", "get", "issue", "cancel"),
        title: "Invoice ID",
        description: "The Razorpay invoice ID",
        requiredWhenShown: true,
      }),
    amount: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        showWhen: [
          { resource: ["payment"], operation: ["capture"] },
          { resource: ["order"], operation: ["create"] },
          { resource: ["refund"], operation: ["create"] },
        ],
        title: "Amount",
        description:
          "Amount in the smallest currency unit (for example, paise for INR). Required for payment capture and order create",
      }),
    currency: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["payment"], operation: ["capture"] },
          { resource: ["order"], operation: ["create"] },
          { resource: ["invoice"], operation: ["create"] },
        ],
        title: "Currency",
        description:
          "Three-letter ISO currency code, for example INR. Required for payment capture and order create",
      }),
    receipt: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["order"], operation: ["create"] },
          { resource: ["refund"], operation: ["create"] },
        ],
        title: "Receipt",
        description: "Your receipt or reference identifier",
      }),
    notes: notesSchema.meta({
      showWhen: [
        { resource: ["order"], operation: ["create"] },
        { resource: ["refund"], operation: ["create"] },
        { resource: ["customer"], operation: ["create"] },
      ],
      title: "Notes",
      description: "Key-value metadata to attach to the record",
    }),
    speed: z
      .enum(["normal", "optimum"])
      .optional()
      .meta({
        ...on("refund", "create"),
        title: "Speed",
        description: "Refund speed. Use optimum for instant refunds when supported",
        labels: { normal: "Normal", optimum: "Optimum" },
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("customer", "create"),
        title: "Name",
        description: "Customer name",
        requiredWhenShown: true,
      }),
    contact: z
      .string()
      .optional()
      .meta({
        ...on("customer", "create"),
        title: "Contact",
        description: "Customer contact number",
        requiredWhenShown: true,
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on("customer", "create"),
        title: "Email",
        description: "Customer email address",
        requiredWhenShown: true,
      }),
    failExisting: z
      .boolean()
      .optional()
      .meta({
        ...on("customer", "create"),
        title: "Fail If Existing",
        description: "Fail the request if a customer with the same details already exists",
      }),
    customerName: z
      .string()
      .optional()
      .meta({
        ...on("invoice", "create"),
        title: "Customer Name",
        description: "Customer name for the invoice. Required when Customer ID is not provided",
      }),
    customerEmail: z
      .string()
      .optional()
      .meta({
        ...on("invoice", "create"),
        title: "Customer Email",
        description: "Customer email for the invoice. Required when Customer ID is not provided",
      }),
    customerContact: z
      .string()
      .optional()
      .meta({
        ...on("invoice", "create"),
        title: "Customer Contact",
        description: "Customer contact number for the invoice",
      }),
    lineItems: z
      .array(lineItemSchema)
      .optional()
      .meta({
        ...on("invoice", "create"),
        title: "Line Items",
        description: "Invoice line items",
        requiredWhenShown: true,
      }),
    from: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("payment", "getMany"),
        title: "From",
        description: "Unix timestamp in seconds for the start of the range",
      }),
    to: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("payment", "getMany"),
        title: "To",
        description: "Unix timestamp in seconds for the end of the range",
      }),
    count: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        ...on(["payment", "order", "refund", "customer", "invoice"], "getMany"),
        title: "Count",
        description: "Number of records to fetch (1-100)",
      }),
    skip: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on(["payment", "order", "refund", "customer", "invoice"], "getMany"),
        title: "Skip",
        description: "Number of records to skip for pagination",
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
    const need = (value: string | undefined, path: string, label: string) => {
      if (!value?.trim()) {
        context.addIssue({
          code: "custom",
          path: [path],
          message: `Razorpay ${op} needs "${label}"`,
        });
      }
    };

    if (op === "payment.capture") {
      need(config.paymentId, "paymentId", "paymentId");
      if (config.amount === undefined) {
        context.addIssue({
          code: "custom",
          path: ["amount"],
          message: `Razorpay ${op} needs "amount"`,
        });
      }
      need(config.currency, "currency", "currency");
    }
    if (op === "payment.get") need(config.paymentId, "paymentId", "paymentId");

    if (op === "order.create") {
      if (config.amount === undefined) {
        context.addIssue({
          code: "custom",
          path: ["amount"],
          message: `Razorpay ${op} needs "amount"`,
        });
      }
      need(config.currency, "currency", "currency");
    }
    if (op === "order.get") need(config.orderId, "orderId", "orderId");

    if (op === "refund.create") need(config.paymentId, "paymentId", "paymentId");
    if (op === "refund.get") need(config.refundId, "refundId", "refundId");

    if (op === "customer.create") {
      need(config.name, "name", "name");
      need(config.contact, "contact", "contact");
      need(config.email, "email", "email");
    }
    if (op === "customer.get") need(config.customerId, "customerId", "customerId");

    if (op === "invoice.create") {
      if (!config.lineItems?.length) {
        context.addIssue({
          code: "custom",
          path: ["lineItems"],
          message: `Razorpay ${op} needs at least one "lineItems" entry`,
        });
      }
      const hasCustomerId = !!config.customerId?.trim();
      if (!hasCustomerId) {
        need(config.customerName, "customerName", "customerName");
        need(config.customerEmail, "customerEmail", "customerEmail");
      }
    }
    if (op === "invoice.get" || op === "invoice.issue" || op === "invoice.cancel") {
      need(config.invoiceId, "invoiceId", "invoiceId");
    }
  });

export type RazorpayConfig = z.output<typeof razorpayConfig>;
