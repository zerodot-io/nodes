// SPDX-License-Identifier: AGPL-3.0-only
import type { LoadOptionsField } from "@zerodot/node-sdk";
import { z } from "zod";

// Resource and operation names follow the Shopify Admin REST API.

export const AUTHENTICATION = ["accessToken", "oAuth2", "apiKey"] as const;
export const RESOURCES = ["order", "product"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  order: ["create", "delete", "get", "getAll", "update"],
  product: ["create", "delete", "get", "getAll", "update"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = ["create", "delete", "get", "getAll", "update"] as const;

type Operation = (typeof ALL_OPERATIONS)[number];

/** Show a field for these operations of a resource. */
const on = (resource: Resource, ...operations: Operation[]) => ({
  showWhen: { resource: [resource], operation: operations },
});

export const FULFILLMENT_STATUSES = ["fulfilled", "null", "partial", "restocked"] as const;
export const INVENTORY_BEHAVIOURS = [
  "bypass",
  "decrementIgnoringPolicy",
  "decrementObeyingPolicy",
] as const;
export const DISCOUNT_TYPES = ["fixedAmount", "percentage", "shipping"] as const;
export const FINANCIAL_STATUSES = [
  "any",
  "authorized",
  "paid",
  "partiallyPaid",
  "partiallyRefunded",
  "pending",
  "refunded",
  "unpaid",
  "voided",
] as const;
export const ORDER_FULFILLMENT_FILTERS = [
  "any",
  "partial",
  "shipped",
  "unfulfilled",
  "unshipped",
] as const;
export const ORDER_STATUSES = ["any", "cancelled", "closed", "open"] as const;
export const PUBLISHED_SCOPES = ["global", "web"] as const;
export const PUBLISHED_STATUSES = ["any", "published", "unpublished"] as const;

const ISO_HINT = "A date and time as ISO 8601, such as 2025-01-31T10:00:00+00:00";

const address = (title: string) =>
  z
    .object({
      firstName: z.string(),
      lastName: z.string(),
      company: z.string(),
      country: z.string(),
      address1: z.string().meta({ title: "Address Line 1" }),
      address2: z.string().meta({ title: "Address Line 2" }),
      city: z.string(),
      province: z.string(),
      zip: z.string().meta({ title: "Zip Code" }),
      phone: z.string(),
    })
    .partial()
    .optional()
    .meta({ title });

const lineItem = z.object({
  productId: z
    .string()
    .optional()
    .meta({
      title: "Product",
      description: "The product that the line item belongs to",
      ...({ loadOptions: "products" } satisfies LoadOptionsField),
    }),
  variantId: z.string().optional().meta({
    title: "Variant ID",
    description: "The ID of the product variant",
  }),
  title: z.string().optional().meta({ description: "The title of the product" }),
  grams: z.string().optional().meta({ description: "The weight of the item in grams" }),
  quantity: z
    .number()
    .int()
    .min(1)
    .default(1)
    .meta({ description: "The number of items that were purchased" }),
  price: z.string().optional(),
});

const discountCode = z.object({
  amount: z
    .string()
    .optional()
    .meta({ description: "The amount that is deducted from the order total" }),
  code: z.string().optional().meta({ description: "The discount code" }),
  type: z
    .enum(DISCOUNT_TYPES)
    .default("fixedAmount")
    .meta({
      labels: { fixedAmount: "Fixed Amount", percentage: "Percentage", shipping: "Shipping" },
      hints: {
        fixedAmount: "Applies the amount as a unit of the currency of the shop",
        percentage: "Applies the amount as a percentage of the order total",
        shipping: "Applies a free shipping discount when the shipping rate is the amount or less",
      },
    }),
});

const orderStatusLabels = {
  fulfilled: "Fulfilled",
  null: "Null",
  partial: "Partial",
  restocked: "Restocked",
};

const productImage = z
  .object({
    created_at: z.string().meta({
      title: "Created At",
      description: "The date and time when the product image was created",
    }),
    id: z.number().meta({ title: "ID", description: "The numeric ID of the product image" }),
    position: z.number().meta({
      description: 'The order of the image in the list. Position 1 is the "main" image',
    }),
    product_id: z
      .number()
      .meta({ title: "Product ID", description: "The ID of the product of the image" }),
    variant_ids: z
      .array(z.number())
      .meta({ title: "Variant IDs", description: "The IDs of the variants of the image" }),
    src: z.string().meta({
      title: "Source",
      description:
        "The location of the product image. Add _small to the file name for a copy at 100 x 100 px, or _2048x2048 for a copy that fits 2048 x 2048 px",
    }),
    width: z.number().meta({ description: "The width of the image. Shopify sets it on upload" }),
    height: z.number().meta({ description: "The height of the image. Shopify sets it on upload" }),
    updated_at: z.string().meta({
      title: "Updated At",
      description: "The date and time when the product image was last changed",
    }),
  })
  .partial();

const productOption = z.object({
  name: z.string().optional().meta({ description: "The name of the option, such as Size" }),
  value: z.string().optional().meta({ description: "The values of the option" }),
});

/** The fields that a product can have. Create and update share them. */
const productFields = {
  body_html: z.string().meta({
    title: "Body HTML",
    description: "A description of the product. It can have HTML",
  }),
  handle: z.string().meta({
    description:
      "A unique text for the product. Shopify makes it from the title. The Liquid language uses it to refer to the product",
  }),
  images: z.array(productImage).meta({
    description: "The images of the product",
  }),
  productOptions: z.array(productOption).meta({
    title: "Options",
    description:
      "The custom property names of the product, such as Size, Color, and Material. Up to 3 options of up to 255 characters each",
  }),
  product_type: z.string().meta({
    description: "A category of the product, for filters and search",
  }),
  published_at: z.string().meta({
    description: `The time when the product was published. ${ISO_HINT}`,
  }),
  published_scope: z.enum(PUBLISHED_SCOPES).meta({
    labels: { global: "Global", web: "Web" },
    hints: {
      global: "Published to the Online Store channel and the Point of Sale channel",
      web: "Published to the Online Store channel only",
    },
  }),
  tags: z.string().meta({
    description:
      "Tags with commas between, for filters and search. Up to 250 tags of up to 255 characters",
  }),
  template_suffix: z.string().meta({
    description:
      'The suffix of the Liquid template of the product page. "suffix" uses the template product.suffix.liquid. Empty uses the default template',
  }),
  vendor: z.string().meta({ description: "The name of the vendor of the product" }),
};

export const shopifyConfig = z
  .object({
    authentication: z
      .enum(AUTHENTICATION)
      .default("accessToken")
      .meta({
        title: "Authentication",
        labels: { accessToken: "Access Token", oAuth2: "OAuth2", apiKey: "API Key" },
        hints: {
          accessToken: "The access token of a custom app",
          oAuth2: "Sign in with a Shopify shop",
          apiKey: "The API key and password of a private app",
        },
      }),
    resource: z
      .enum(RESOURCES)
      .default("order")
      .meta({
        labels: { order: "Order", product: "Product" },
        hints: { order: "An order of the shop", product: "A product of the shop" },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        labels: {
          create: "Create",
          delete: "Delete",
          get: "Get",
          getAll: "Get Many",
          update: "Update",
        },
        hints: {
          create: "Create an order or a product",
          delete: "Delete an order or a product",
          get: "Get an order or a product",
          getAll: "Get many orders or products",
          update: "Change an order or a product",
        },
      }),

    // order
    orderId: z
      .string()
      .optional()
      .meta({
        ...on("order", "delete", "get", "update"),
        title: "Order ID",
        requiredWhenShown: true,
      }),
    lineItems: z
      .array(lineItem)
      .default([])
      .meta({
        ...on("order", "create"),
        title: "Line Items",
        description: "The items of the order. The order needs at least one",
      }),
    orderAdditionalFields: z
      .object({
        billingAddressUi: address("Billing Address"),
        discountCodesUi: z.array(discountCode).meta({ title: "Discount Codes" }),
        email: z.string().meta({ description: "The email address of the customer" }),
        fulfillmentStatus: z.enum(FULFILLMENT_STATUSES).meta({
          labels: orderStatusLabels,
          hints: {
            fulfilled: "Every line item of the order is fulfilled",
            null: "No line item of the order is fulfilled",
            partial: "At least one line item of the order is fulfilled",
            restocked: "Every line item is restocked and the order is canceled",
          },
        }),
        inventoryBehaviour: z.enum(INVENTORY_BEHAVIOURS).meta({
          description: "What to do with the inventory",
          labels: {
            bypass: "Bypass",
            decrementIgnoringPolicy: "Decrement Ignoring Policy",
            decrementObeyingPolicy: "Decrement Obeying Policy",
          },
          hints: {
            bypass: "Do not claim inventory",
            decrementIgnoringPolicy:
              "Ignore the inventory policy of the product and claim inventory",
            decrementObeyingPolicy:
              "Follow the inventory policy of the product and claim inventory",
          },
        }),
        locationId: z.string().meta({
          title: "Location",
          description: "The location where the order was processed",
          ...({ loadOptions: "locations" } satisfies LoadOptionsField),
        }),
        note: z.string().meta({ description: "A note of the shop owner for the order" }),
        sendFulfillmentReceipt: z
          .boolean()
          .meta({ description: "Send a shipping confirmation to the customer" }),
        sendReceipt: z
          .boolean()
          .meta({ description: "Send an order confirmation to the customer" }),
        shippingAddressUi: address("Shipping Address"),
        sourceName: z.string().meta({
          description: "Where the order came from. You can set it only when you create the order",
        }),
        tags: z.string().meta({ description: "Tags of the order, with commas between" }),
        test: z.boolean().meta({ description: "Mark the order as a test order" }),
      })
      .partial()
      .default({})
      .meta({ ...on("order", "create"), title: "Additional Fields", ui: "collection" }),
    orderGetOptions: z
      .object({
        fields: z.string().meta({
          description:
            "The fields of the order to return, with commas between. Empty returns all fields",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on("order", "get"), title: "Options", ui: "collection" }),
    orderGetAllOptions: z
      .object({
        attributionAppId: z.string().meta({
          title: "Attribution App ID",
          description:
            "Only orders of this app, by the ID of the app. Use current for the app that calls the API",
        }),
        createdAtMin: z
          .string()
          .meta({ description: `Only orders made at or after this time. ${ISO_HINT}` }),
        createdAtMax: z
          .string()
          .meta({ description: `Only orders made at or before this time. ${ISO_HINT}` }),
        financialStatus: z.enum(FINANCIAL_STATUSES).meta({
          description: "Only orders with this financial status",
          labels: {
            any: "Any",
            authorized: "Authorized",
            paid: "Paid",
            partiallyPaid: "Partially Paid",
            partiallyRefunded: "Partially Refunded",
            pending: "Pending",
            refunded: "Refunded",
            unpaid: "Unpaid",
            voided: "Voided",
          },
          hints: { unpaid: "Authorized and partially paid orders" },
        }),
        fulfillmentStatus: z.enum(ORDER_FULFILLMENT_FILTERS).meta({
          description: "Only orders with this fulfillment status",
          labels: {
            any: "Any",
            partial: "Partial",
            shipped: "Shipped",
            unfulfilled: "Unfulfilled",
            unshipped: "Unshipped",
          },
          hints: {
            partial: "Partially shipped orders",
            shipped: "Orders with the fulfillment status fulfilled",
            unfulfilled: "Orders with the fulfillment status null or partial",
            unshipped: "Orders that are not shipped yet. The fulfillment status is null",
          },
        }),
        fields: z.string().meta({
          description:
            "The fields of the orders to return, with commas between. Empty returns all fields",
        }),
        ids: z.string().meta({
          title: "IDs",
          description: "Only the orders with these IDs, with commas between",
        }),
        processedAtMax: z
          .string()
          .meta({ description: `Only orders imported at or before this time. ${ISO_HINT}` }),
        processedAtMin: z
          .string()
          .meta({ description: `Only orders imported at or after this time. ${ISO_HINT}` }),
        status: z.enum(ORDER_STATUSES).meta({
          description: "Only orders with this status",
          labels: { any: "Any", cancelled: "Cancelled", closed: "Closed", open: "Open" },
          hints: { any: "Any status, also archived orders" },
        }),
        sinceId: z.string().meta({
          title: "Since ID",
          description: "Only orders after this ID",
        }),
        updatedAtMax: z
          .string()
          .meta({ description: `Only orders changed at or before this time. ${ISO_HINT}` }),
        updatedAtMin: z
          .string()
          .meta({ description: `Only orders changed at or after this time. ${ISO_HINT}` }),
      })
      .partial()
      .default({})
      .meta({ ...on("order", "getAll"), title: "Options", ui: "collection" }),
    orderUpdateFields: z
      .object({
        email: z.string().meta({ description: "The email address of the customer" }),
        locationId: z.string().meta({
          title: "Location",
          description: "The location where the order was processed",
          ...({ loadOptions: "locations" } satisfies LoadOptionsField),
        }),
        note: z.string().meta({ description: "A note of the shop owner for the order" }),
        shippingAddressUi: address("Shipping Address"),
        sourceName: z.string().meta({ description: "Where the order came from" }),
        tags: z.string().meta({ description: "Tags of the order, with commas between" }),
      })
      .partial()
      .default({})
      .meta({ ...on("order", "update"), title: "Update Fields", ui: "collection" }),

    // product
    productId: z
      .string()
      .optional()
      .meta({
        ...on("product", "delete", "get", "update"),
        title: "Product ID",
        requiredWhenShown: true,
      }),
    title: z
      .string()
      .optional()
      .meta({
        ...on("product", "create"),
        description: "The name of the product",
        requiredWhenShown: true,
      }),
    productAdditionalFields: z
      .object(productFields)
      .partial()
      .default({})
      .meta({ ...on("product", "create"), title: "Additional Fields", ui: "collection" }),
    productUpdateFields: z
      .object({
        ...productFields,
        title: z.string().meta({ description: "The name of the product" }),
      })
      .partial()
      .default({})
      .meta({ ...on("product", "update"), title: "Update Fields", ui: "collection" }),
    productGetFields: z
      .object({
        fields: z.string().meta({
          description:
            "The fields of the product to return, with commas between. Empty returns all fields",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on("product", "get"), title: "Additional Fields", ui: "collection" }),
    productGetAllFields: z
      .object({
        collection_id: z
          .string()
          .meta({ title: "Collection ID", description: "Only products of this collection" }),
        created_at_max: z
          .string()
          .meta({ description: `Only products made before this time. ${ISO_HINT}` }),
        created_at_min: z
          .string()
          .meta({ description: `Only products made after this time. ${ISO_HINT}` }),
        fields: z.string().meta({
          description: "Only these fields, with commas between",
        }),
        handle: z.string().meta({ description: "Only the product with this handle" }),
        ids: z.string().meta({
          title: "IDs",
          description: "Only the products with these IDs, with commas between",
        }),
        presentment_currencies: z.string().meta({
          description:
            "Only presentment prices in these currencies, as ISO 4217 codes with commas between",
        }),
        product_type: z.string().meta({ description: "Only products of this type" }),
        published_at_max: z
          .string()
          .meta({ description: `Only products published before this time. ${ISO_HINT}` }),
        published_at_min: z
          .string()
          .meta({ description: `Only products published after this time. ${ISO_HINT}` }),
        published_status: z.enum(PUBLISHED_STATUSES).meta({
          description: "Only products with this published status",
          labels: { any: "Any", published: "Published", unpublished: "Unpublished" },
        }),
        title: z.string().meta({ description: "Only products with this title" }),
        updated_at_max: z
          .string()
          .meta({ description: `Only products changed before this time. ${ISO_HINT}` }),
        updated_at_min: z
          .string()
          .meta({ description: `Only products changed after this time. ${ISO_HINT}` }),
        vendor: z.string().meta({ description: "Only products of this vendor" }),
      })
      .partial()
      .default({})
      .meta({ ...on("product", "getAll"), title: "Additional Fields", ui: "collection" }),

    returnAll: z
      .boolean()
      .default(false)
      .meta({
        showWhen: [
          { resource: ["order"], operation: ["getAll"] },
          { resource: ["product"], operation: ["getAll"] },
        ],
        description: "Return all results, or only up to the limit",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(250)
      .default(50)
      .meta({
        showWhen: [
          { resource: ["order"], operation: ["getAll"], returnAll: [false] },
          { resource: ["product"], operation: ["getAll"], returnAll: [false] },
        ],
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

export type ShopifyConfig = z.output<typeof shopifyConfig>;
