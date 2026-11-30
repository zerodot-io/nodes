// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { ShopifyConfig } from "./config";

export type ShopifyRequest = {
  call: Call;
  /** A list: the items are in this key of each page. */
  itemsKey?: string;
  /** The answer is in this key of the body, such as `order`. */
  resultKey?: string;
  /** The call has no answer body. The node gives `{ success: true }`. */
  empty?: boolean;
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Shopify ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be digits only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^\d{1,30}$/.test(text)) {
    throw new Error(`Shopify ${operation}: "${name}" is not a valid ID`);
  }
  return text;
};

/** An ID of a body. A number text becomes a number. */
const numeric = (value: string | undefined): number | string | undefined => {
  const text = value?.trim();
  if (!text) return undefined;
  return /^\d+$/.test(text) ? Number(text) : text;
};

const clean = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(body).filter(
      ([, value]) => value !== undefined && value !== "" && value !== null,
    ),
  );

const snake = (name: string): string => name.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);

/** An object with its keys in snake case, without the empty values. */
const snaked = (
  value: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined => {
  if (!value) return undefined;
  const result = clean(Object.fromEntries(Object.entries(value).map(([k, v]) => [snake(k), v])));
  return Object.keys(result).length > 0 ? result : undefined;
};

type Fields = Record<string, unknown>;

/** The Location field wins over the older `locationId` inside the field group. */
const withLocation = (fields: Fields, locationId: string | undefined): Fields =>
  locationId?.trim() ? { ...fields, locationId } : fields;

/** The order fields that create and update share. */
function orderBody(fields: Fields): Record<string, unknown> {
  return {
    email: fields.email || undefined,
    location_id: numeric(fields.locationId as string | undefined),
    note: fields.note || undefined,
    source_name: fields.sourceName || undefined,
    tags: fields.tags || undefined,
    shipping_address: snaked(fields.shippingAddressUi as Fields | undefined),
  };
}

/** The option names of Shopify use snake case and the type names use `fixed_amount`. */
const snakeValue = (value: unknown): unknown => (typeof value === "string" ? snake(value) : value);

/** The product fields. The options become a list with the values split at commas. */
function productBody(fields: Fields): Record<string, unknown> {
  const { productOptions, images, ...rest } = fields;
  const options = ((productOptions as { name?: string; value?: string }[] | undefined) ?? [])
    .map((option) => ({
      name: option.name,
      values: (option.value ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    }))
    .filter((option) => option.name);
  const pictures = ((images as Fields[] | undefined) ?? []).map((image) => clean(image));
  return clean({
    ...rest,
    images: pictures.length > 0 ? pictures : undefined,
    options: options.length > 0 ? options : undefined,
  });
}

/** The Shopify call for one operation, without the network. */
export function buildRequest(c: ShopifyConfig): ShopifyRequest {
  const op = `${c.resource}.${c.operation}`;
  switch (op) {
    case "order.create": {
      const fields = withLocation(c.orderAdditionalFields as Fields, c.locationId);
      if (c.lineItems.length === 0) throw new Error("Shopify order.create needs a line item");
      const discounts = ((fields.discountCodesUi as Fields[] | undefined) ?? []).map((item) =>
        clean({ ...item, type: snakeValue(item.type) }),
      );
      const order = clean({
        line_items: c.lineItems.map((item) =>
          clean({
            product_id: numeric(item.productId),
            variant_id: numeric(item.variantId),
            title: item.title,
            grams: item.grams,
            quantity: item.quantity,
            price: item.price,
          }),
        ),
        fulfillment_status:
          fields.fulfillmentStatus === "null" ? null : fields.fulfillmentStatus || undefined,
        inventory_behaviour: snakeValue(fields.inventoryBehaviour),
        send_fulfillment_receipt: fields.sendFulfillmentReceipt ? true : undefined,
        send_receipt: fields.sendReceipt ? true : undefined,
        test: fields.test ? true : undefined,
        discount_codes: discounts.length > 0 ? discounts : undefined,
        billing_address: snaked(fields.billingAddressUi as Fields | undefined),
        ...orderBody(fields),
      });
      // `fulfillment_status: null` is a real value, so it is set after the clean.
      if (fields.fulfillmentStatus === "null") order.fulfillment_status = null;
      return {
        call: { method: "POST", path: "/orders.json", body: { order } },
        resultKey: "order",
      };
    }
    case "order.delete":
      return {
        call: { method: "DELETE", path: `/orders/${id(c.orderId, "orderId", op)}.json` },
        empty: true,
      };
    case "order.get":
      return {
        call: {
          method: "GET",
          path: `/orders/${id(c.orderId, "orderId", op)}.json`,
          query: { fields: c.orderGetOptions.fields },
        },
        resultKey: "order",
      };
    case "order.getAll": {
      const o = c.orderGetAllOptions;
      return {
        call: {
          method: "GET",
          path: "/orders.json",
          query: {
            fields: o.fields,
            attribution_app_id: o.attributionAppId,
            created_at_min: o.createdAtMin,
            created_at_max: o.createdAtMax,
            updated_at_max: o.updatedAtMax,
            updated_at_min: o.updatedAtMin,
            processed_at_min: o.processedAtMin,
            processed_at_max: o.processedAtMax,
            since_id: o.sinceId,
            ids: o.ids,
            status: o.status,
            financial_status: snakeValue(o.financialStatus) as string | undefined,
            fulfillment_status: o.fulfillmentStatus,
          },
        },
        itemsKey: "orders",
      };
    }
    case "order.update":
      return {
        call: {
          method: "PUT",
          path: `/orders/${id(c.orderId, "orderId", op)}.json`,
          body: {
            order: clean(orderBody(withLocation(c.orderUpdateFields as Fields, c.locationId))),
          },
        },
        resultKey: "order",
      };
    case "product.create":
      return {
        call: {
          method: "POST",
          path: "/products.json",
          body: {
            product: {
              ...productBody(c.productAdditionalFields as Fields),
              title: need(c.title, "title", op),
            },
          },
        },
        resultKey: "product",
      };
    case "product.delete":
      return {
        call: { method: "DELETE", path: `/products/${id(c.productId, "productId", op)}.json` },
        empty: true,
      };
    case "product.get":
      return {
        call: {
          method: "GET",
          path: `/products/${id(c.productId, "productId", op)}.json`,
          query: { fields: c.productGetFields.fields },
        },
        resultKey: "product",
      };
    case "product.getAll":
      return {
        call: {
          method: "GET",
          path: "/products.json",
          query: clean(c.productGetAllFields as Fields) as Record<string, string>,
        },
        itemsKey: "products",
      };
    case "product.update":
      return {
        call: {
          method: "PUT",
          path: `/products/${id(c.productId, "productId", op)}.json`,
          body: { product: productBody(c.productUpdateFields as Fields) },
        },
        resultKey: "product",
      };
    default:
      throw new Error(`Shopify does not know the operation "${op}"`);
  }
}
