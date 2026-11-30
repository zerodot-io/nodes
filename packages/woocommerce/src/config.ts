// SPDX-License-Identifier: AGPL-3.0-only
import type { LoadOptionsField } from "@zerodot/node-sdk";
import { z } from "zod";

// Resource and operation names follow the WooCommerce REST API (v3).

export const RESOURCES = ["customer", "order", "product"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS = ["create", "delete", "get", "getAll", "update"] as const;

export const ORDER_STATUSES = [
  "cancelled",
  "completed",
  "failed",
  "on-hold",
  "pending",
  "processing",
  "refunded",
  "trash",
] as const;
export const SORT_ORDERS = ["asc", "desc"] as const;
export const PRODUCT_TYPES = ["simple", "grouped", "external", "variable"] as const;
export const STOCK_STATUSES = ["instock", "outofstock", "onbackorder"] as const;

/** Show a field for these operations of one resource, or of many resources. */
const on = (
  resources: readonly Resource[],
  operations: readonly (typeof OPERATIONS)[number][],
) => ({
  showWhen: { resource: [...resources], operation: [...operations] },
});

const ISO_HINT = "A date and time as ISO 8601, such as 2025-01-31T10:00:00";
const IDS_HINT = "IDs with commas between, such as 12,15";

/** The meta of a field that loads its options from the store, with a search in the store. */
const loads = (loadOptions: string): LoadOptionsField => ({ loadOptions, searchable: true });

const sortLabels = { asc: "ASC", desc: "DESC" };

// ----- shared parts -----

const metaPair = z.object({
  key: z.string().meta({ description: "Name of the metadata key to add" }),
  value: z.string().meta({ description: "Value to set for the metadata key" }),
});
const metadata = z.array(metaPair);

/** The address of a customer. The names are the names of the API. */
const customerAddress = z
  .object({
    first_name: z.string(),
    last_name: z.string(),
    company: z.string(),
    address_1: z.string(),
    address_2: z.string(),
    city: z.string(),
    state: z.string(),
    postcode: z.string(),
    country: z.string(),
    email: z.string().meta({ placeholder: "name@email.com" }),
    phone: z.string(),
  })
  .partial();

const customerUpdateFields = z
  .object({
    billing: customerAddress.meta({ title: "Billing Address" }),
    first_name: z.string(),
    last_name: z.string(),
    meta_data: z.array(metaPair).meta({ title: "Metadata" }),
    shipping: customerAddress.meta({ title: "Shipping Address" }),
  })
  .partial();

const customerCreateFields = customerUpdateFields
  .extend({
    password: z.string(),
    username: z.string(),
  })
  .partial();

const productFields = {
  backorders: z.enum(["no", "notify", "yes"]).meta({
    labels: { no: "No", notify: "Notify", yes: "Yes" },
    description: "If managing stock, this controls if backorders are allowed",
  }),
  buttonText: z.string().meta({
    description: "Product external button text. Only for external products",
  }),
  catalogVisibility: z.enum(["visible", "catalog", "search", "hidden"]).meta({
    labels: { visible: "Visible", catalog: "Catalog", search: "Search", hidden: "Hidden" },
  }),
  categories: z.string().meta({
    title: "Category IDs",
    description: `Old field. Use the Categories field. ${IDS_HINT}`,
  }),
  crossSellIds: z.string().meta({
    title: "Cross Sell IDs",
    description: `The IDs of the cross-sell products. ${IDS_HINT}`,
  }),
  dateOnSaleFrom: z.string().meta({
    description: `Start date of the sale price, in the time zone of the site. ${ISO_HINT}`,
  }),
  dateOnSaleTo: z.string().meta({
    description: `End date of the sale price, in the time zone of the site. ${ISO_HINT}`,
  }),
  description: z.string().meta({ description: "Product description" }),
  downloadable: z.boolean().meta({ description: "Whether the product is downloadable" }),
  externalUrl: z.string().meta({
    title: "External URL",
    description: "Product external URL. Only for external products",
  }),
  featured: z.boolean().meta({ description: "Whether the product is featured" }),
  manageStock: z.boolean().meta({ description: "Stock management at product level" }),
  menuOrder: z.number().int().meta({ description: "Menu order, used to custom sort products" }),
  parentId: z.string().meta({ title: "Parent ID", description: "Product parent ID" }),
  purchaseNote: z.string().meta({
    description: "Optional note to send the customer after purchase",
  }),
  regularPrice: z.string().meta({ description: "Product regular price" }),
  reviewsAllowed: z.boolean().meta({ description: "Whether to allow reviews" }),
  salePrice: z.string().meta({ description: "Product sale price" }),
  shippingClass: z.string().meta({ description: "Shipping class slug" }),
  shortDescription: z.string().meta({ description: "Product short description" }),
  sku: z.string().meta({ title: "SKU", description: "Unique identifier" }),
  slug: z.string().meta({ description: "Product slug" }),
  soldIndividually: z.boolean().meta({
    description: "Whether to allow one item to be bought in a single order",
  }),
  status: z.enum(["draft", "pending", "private", "publish"]).meta({
    labels: { draft: "Draft", pending: "Pending", private: "Private", publish: "Publish" },
    description: "A named status for the product",
  }),
  stockQuantity: z.number().int(),
  stockStatus: z.enum(STOCK_STATUSES).meta({
    labels: { instock: "In Stock", outofstock: "Out Of Stock", onbackorder: "On Back Order" },
    description: "Controls the stock status of the product",
  }),
  tags: z
    .string()
    .meta({ title: "Tag IDs", description: `Old field. Use the Tags field. ${IDS_HINT}` }),
  taxClass: z.string(),
  taxStatus: z.enum(["taxable", "shipping", "none"]).meta({
    labels: { taxable: "Taxable", shipping: "Shipping", none: "None" },
  }),
  type: z.enum(PRODUCT_TYPES).meta({
    labels: { simple: "Simple", grouped: "Grouped", external: "External", variable: "Variable" },
    description: "Product type",
  }),
  upsellIds: z.string().meta({
    title: "Upsell IDs",
    description: `The IDs of the up-sell products. ${IDS_HINT}`,
  }),
  virtual: z.boolean().meta({ description: "Whether the product is virtual" }),
  weight: z.string().meta({ description: "Product weight" }),
};

const productCreateFields = z.object(productFields).partial();
const productUpdateFields = z
  .object({ ...productFields, name: z.string().meta({ description: "Product name" }) })
  .partial();

const orderFields = {
  currency: z.string().meta({ description: "Currency the order was created with" }),
  customerId: z.string().meta({
    title: "Customer ID",
    description: "User ID who owns the order. 0 for guests",
  }),
  customerNote: z.string().meta({ description: "Note left by customer during checkout" }),
  parentId: z.string().meta({ title: "Parent ID", description: "Parent order ID" }),
  paymentMethodId: z.string().meta({ title: "Payment Method ID" }),
  paymentMethodTitle: z.string(),
  status: z.enum(ORDER_STATUSES).meta({
    labels: {
      cancelled: "Cancelled",
      completed: "Completed",
      failed: "Failed",
      "on-hold": "on-hold",
      pending: "Pending",
      processing: "Processing",
      refunded: "Refunded",
      trash: "Trash",
    },
  }),
  transactionID: z.string().meta({
    title: "Transaction ID",
    description: "Unique transaction ID",
  }),
};

const orderCreateFields = z
  .object({
    ...orderFields,
    setPaid: z.boolean().meta({
      description:
        "Whether the order is paid. It will set the status to processing and reduce stock items",
    }),
  })
  .partial();
const orderUpdateFields = z.object(orderFields).partial();

const addressFields = {
  firstName: z.string(),
  lastName: z.string(),
  company: z.string(),
  address_1: z.string().meta({ title: "Address Line 1" }),
  address_2: z.string().meta({ title: "Address Line 2" }),
  city: z.string(),
  state: z.string().meta({ description: "ISO code or name of the state, province or district" }),
  postcode: z.string().meta({ title: "Postal Code" }),
  country: z.string(),
};
const billingAddress = z
  .object({
    ...addressFields,
    email: z.string().meta({ placeholder: "name@email.com" }),
    phone: z.string(),
  })
  .partial();
const shippingAddress = z.object(addressFields).partial();

const lineMetadata = metadata.optional().meta({ title: "Metadata", description: "Meta data" });

const couponLine = z
  .object({
    code: z.string().meta({ description: "Coupon code" }),
    metadata: lineMetadata,
  })
  .partial();
const feeLine = z
  .object({
    name: z.string().meta({ description: "Fee name" }),
    taxClass: z.string().meta({ description: "Tax class of fee" }),
    taxStatus: z.enum(["taxable", "none"]).meta({
      labels: { taxable: "Taxable", none: "None" },
      description: "Tax status of fee",
    }),
    total: z.string().meta({ description: "Line total (after discounts)" }),
    metadata: lineMetadata,
  })
  .partial();
const lineItem = z
  .object({
    name: z.string().meta({ description: "Product name" }),
    productId: z.number().int().meta({ title: "Product ID" }),
    variationId: z
      .number()
      .int()
      .meta({ title: "Variation ID", description: "Variation ID, if applicable" }),
    quantity: z.number().meta({ description: "Quantity ordered" }),
    taxClass: z.string().meta({ description: "Slug of the tax class of product" }),
    subtotal: z.string().meta({ description: "Line subtotal (before discounts)" }),
    total: z.string().meta({ description: "Line total (after discounts)" }),
    metadata: lineMetadata,
  })
  .partial();
const shippingLine = z
  .object({
    methodTitle: z.string().meta({ description: "Shipping method name" }),
    methodId: z.string().meta({ title: "Method ID", description: "Shipping method ID" }),
    total: z.string().meta({ description: "Line total (after discounts)" }),
    metadata: lineMetadata,
  })
  .partial();

const dimensions = z
  .object({
    height: z.string().meta({ description: "Product height" }),
    length: z.string().meta({ description: "Product length" }),
    width: z.string().meta({ description: "Product width" }),
  })
  .partial();
const image = z
  .object({
    alt: z.string().meta({ description: "Image alternative text" }),
    src: z.string().meta({ title: "Src", description: "Image URL" }),
    name: z.string().meta({ description: "Image name" }),
  })
  .partial();

const customerFilters = z
  .object({
    email: z.string().meta({
      placeholder: "name@email.com",
      description: "Email address to filter customers by",
    }),
    order: z
      .enum(SORT_ORDERS)
      .meta({ title: "Sort Order", labels: { asc: "Ascending", desc: "Descending" } }),
    orderby: z.enum(["id", "include", "name", "registered_date"]).meta({
      title: "Order By",
      labels: { id: "ID", include: "Include", name: "Name", registered_date: "Registered Date" },
    }),
  })
  .partial();

const productOptions = z
  .object({
    after: z.string().meta({ description: `Only products published after this time. ${ISO_HINT}` }),
    before: z
      .string()
      .meta({ description: `Only products published before this time. ${ISO_HINT}` }),
    category: z.string().meta({
      title: "Category ID",
      description: "Old field. Use the Category field",
    }),
    context: z.enum(["view", "embed", "edit"]).meta({
      labels: { view: "View", embed: "Embed", edit: "Edit" },
      description: "Scope under which the request is made. It sets the fields in the answer",
    }),
    featured: z
      .boolean()
      .meta({ description: "Whether to limit the result set to featured products" }),
    maxPrice: z.string().meta({ description: "Limit result set to products with a maximum price" }),
    minPrice: z.string().meta({ description: "Limit result set to products with a minimum price" }),
    order: z
      .enum(SORT_ORDERS)
      .meta({ labels: sortLabels, description: "Order sort attribute ascending or descending" }),
    orderBy: z.enum(["date", "id", "include", "slug", "title"]).meta({
      labels: { date: "Date", id: "ID", include: "Include", slug: "Slug", title: "Title" },
      description: "Sort collection by object attribute",
    }),
    search: z.string().meta({ description: "Limit results to those matching a string" }),
    sku: z
      .string()
      .meta({ title: "SKU", description: "Limit result set to products with a specific SKU" }),
    slug: z.string().meta({ description: "Limit result set to products with a specific slug" }),
    status: z.enum(["any", "draft", "pending", "private", "publish"]).meta({
      labels: {
        any: "Any",
        draft: "Draft",
        pending: "Pending",
        private: "Private",
        publish: "Publish",
      },
      description: "Limit result set to products assigned a specific status",
    }),
    stockStatus: z.enum(STOCK_STATUSES).meta({
      labels: { instock: "In Stock", outofstock: "Out Of Stock", onbackorder: "On Back Order" },
      description: "Controls the stock status of the product",
    }),
    tag: z.string().meta({
      title: "Tag ID",
      description: "Old field. Use the Tag field",
    }),
    taxClass: z.enum(["standard", "reduced-rate", "zero-rate"]).meta({
      labels: { standard: "Standard", "reduced-rate": "Reduced Rate", "zero-rate": "Zero Rate" },
      description: "Limit result set to products with a specific tax class",
    }),
    type: z.enum(PRODUCT_TYPES).meta({
      labels: { simple: "Simple", grouped: "Grouped", external: "External", variable: "Variable" },
      description: "Product type",
    }),
  })
  .partial();

const orderOptions = z
  .object({
    after: z.string().meta({ description: `Only orders published after this time. ${ISO_HINT}` }),
    before: z.string().meta({ description: `Only orders published before this time. ${ISO_HINT}` }),
    customer: z
      .string()
      .meta({ description: "Limit result set to orders assigned a specific customer" }),
    decimalPoints: z.number().int().min(0).max(10).meta({
      description: "Number of decimal points to use in each resource",
    }),
    order: z
      .enum(SORT_ORDERS)
      .meta({ labels: sortLabels, description: "Order sort attribute ascending or descending" }),
    product: z
      .string()
      .meta({ description: "Limit result set to orders assigned a specific product" }),
    orderBy: z.enum(["date", "id", "include", "slug", "title"]).meta({
      labels: { date: "Date", id: "ID", include: "Include", slug: "Slug", title: "Title" },
      description: "Sort collection by object attribute",
    }),
    search: z.string().meta({ description: "Limit results to those matching a string" }),
    status: z.enum(["any", ...ORDER_STATUSES]).meta({
      labels: {
        any: "Any",
        cancelled: "Cancelled",
        completed: "Completed",
        failed: "Failed",
        "on-hold": "On-Hold",
        pending: "Pending",
        processing: "Processing",
        refunded: "Refunded",
        trash: "Trash",
      },
      description: "Limit result set to orders assigned a specific status",
    }),
  })
  .partial();

const orderWrite = on(["order"], ["create", "update"]);
const productWrite = on(["product"], ["create", "update"]);

export const woocommerceConfig = z.object({
  resource: z
    .enum(RESOURCES)
    .default("product")
    .meta({
      labels: { customer: "Customer", order: "Order", product: "Product" },
      hints: {
        customer: "A customer of the store",
        order: "An order of the store",
        product: "A product of the store",
      },
    }),
  operation: z
    .enum(OPERATIONS)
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
        create: "Create an item",
        delete: "Delete an item for always",
        get: "Retrieve one item",
        getAll: "Retrieve many items",
        update: "Change an item",
      },
    }),
  // customer
  email: z
    .string()
    .optional()
    .meta({ ...on(["customer"], ["create"]), placeholder: "name@email.com" }),
  customerId: z
    .string()
    .optional()
    .meta({
      ...on(["customer"], ["delete", "get", "update"]),
      title: "Customer ID",
      description: "The ID of the customer",
    }),
  customerAdditionalFields: customerCreateFields
    .default({})
    .meta({ ...on(["customer"], ["create"]), title: "Additional Fields" }),
  customerUpdateFields: customerUpdateFields
    .default({})
    .meta({ ...on(["customer"], ["update"]), title: "Update Fields" }),
  customerFilters: customerFilters
    .default({})
    .meta({ ...on(["customer"], ["getAll"]), title: "Filters" }),
  // product
  name: z
    .string()
    .optional()
    .meta({ ...on(["product"], ["create"]), description: "Product name" }),
  productId: z
    .string()
    .optional()
    .meta({
      ...on(["product"], ["delete", "get", "update"]),
      title: "Product ID",
      description: "The ID of the product",
    }),
  productAdditionalFields: productCreateFields
    .default({})
    .meta({ ...on(["product"], ["create"]), title: "Additional Fields" }),
  productUpdateFields: productUpdateFields
    .default({})
    .meta({ ...on(["product"], ["update"]), title: "Update Fields" }),
  // These four fields load their options from the store. The old fields in the collections
  // still work, so a saved workflow keeps running.
  categories: z
    .array(z.string())
    .optional()
    .meta({
      ...productWrite,
      title: "Category Names or IDs",
      description: "The categories of the product",
      ...loads("categories"),
    }),
  tags: z
    .array(z.string())
    .optional()
    .meta({
      ...productWrite,
      title: "Tag Names or IDs",
      description: "The tags of the product",
      ...loads("tags"),
    }),
  category: z
    .string()
    .optional()
    .meta({
      ...on(["product"], ["getAll"]),
      title: "Category Name or ID",
      description: "Limit result set to products assigned a specific category ID",
      ...loads("categories"),
    }),
  tag: z
    .string()
    .optional()
    .meta({
      ...on(["product"], ["getAll"]),
      title: "Tag Name or ID",
      description: "Limit result set to products assigned a specific tag ID",
      ...loads("tags"),
    }),
  dimensions: dimensions.optional().meta({ ...productWrite, description: "Product dimensions" }),
  images: z
    .array(image)
    .optional()
    .meta({ ...productWrite, description: "Product images" }),
  productOptions: productOptions
    .default({})
    .meta({ ...on(["product"], ["getAll"]), title: "Options" }),
  // order
  orderId: z
    .string()
    .optional()
    .meta({
      ...on(["order"], ["delete", "get", "update"]),
      title: "Order ID",
      description: "The ID of the order",
    }),
  orderAdditionalFields: orderCreateFields
    .default({})
    .meta({ ...on(["order"], ["create"]), title: "Additional Fields" }),
  orderUpdateFields: orderUpdateFields
    .default({})
    .meta({ ...on(["order"], ["update"]), title: "Update Fields" }),
  billing: billingAddress.optional().meta({ ...orderWrite, description: "Billing address" }),
  shipping: shippingAddress.optional().meta({ ...orderWrite, description: "Shipping address" }),
  couponLines: z
    .array(couponLine)
    .optional()
    .meta({ ...orderWrite, description: "Coupons line data" }),
  feeLines: z
    .array(feeLine)
    .optional()
    .meta({ ...orderWrite, description: "Fee line data" }),
  lineItems: z
    .array(lineItem)
    .optional()
    .meta({ ...orderWrite, description: "Line item data" }),
  shippingLines: z
    .array(shippingLine)
    .optional()
    .meta({ ...orderWrite, description: "Shipping line data" }),
  metadata: metadata.optional().meta({
    showWhen: [
      { resource: ["product"], operation: ["create", "update"] },
      { resource: ["order"], operation: ["create", "update"] },
    ],
    title: "Metadata",
    description: "Meta data",
  }),
  orderOptions: orderOptions.default({}).meta({ ...on(["order"], ["getAll"]), title: "Options" }),
  // lists
  returnAll: z
    .boolean()
    .default(false)
    .meta({
      ...on(RESOURCES, ["getAll"]),
      description: "Whether to return all results or only up to a given limit",
    }),
  limit: z
    .number()
    .int()
    .min(1)
    .max(5000)
    .default(50)
    .meta({
      showWhen: { resource: [...RESOURCES], operation: ["getAll"], returnAll: [false] },
      description: "Max number of results to return",
    }),
  timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
});

export type WooCommerceConfig = z.output<typeof woocommerceConfig>;
