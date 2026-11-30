// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { WooCommerceConfig } from "./config";

export type WooRequest = {
  call: Call;
  /** A list: the node reads pages until it has the limit, or all pages. */
  list?: boolean;
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`WooCommerce ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be digits only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^\d{1,20}$/.test(text)) {
    throw new Error(`WooCommerce ${operation}: "${name}" is not a valid ID`);
  }
  return text;
};

/** A whole number from a text. Empty text gives undefined. */
const intOf = (value: string | undefined, name: string, operation: string): number | undefined => {
  if (value === undefined || value.trim() === "") return undefined;
  const number = Number(value);
  if (!Number.isInteger(number)) {
    throw new Error(`WooCommerce ${operation}: "${name}" is not a whole number`);
  }
  return number;
};

/** IDs with commas between, as numbers. */
export const idsOf = (text: string | undefined, name: string, operation: string): number[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const number = Number(item);
      if (!Number.isInteger(number)) {
        throw new Error(`WooCommerce ${operation}: "${name}" has a value that is not an ID`);
      }
      return number;
    });

/** `taxClass` as `tax_class`. `metadata` as `meta_data`. `address_1` stays. */
export function snake(key: string): string {
  if (key === "metadata") return "meta_data";
  if (key === "transactionID") return "transaction_id";
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

type Row = Record<string, unknown>;

/** A copy with snake case keys. A line with metadata gets `meta_data`. Undefined values go. */
function snaked(row: Row): Row {
  const result: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === undefined) continue;
    result[snake(key)] = value;
  }
  return result;
}

const hasKeys = (row: Row | undefined): row is Row =>
  row !== undefined && Object.values(row).some((value) => value !== undefined);

/** Fields of a product. The tags and categories are `{ id }` objects. */
export function productBody(fields: Row, operation: string): Row {
  const body: Row = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (key === "categories" || key === "tags") {
      body[key] = idsOf(String(value), key, operation).map((item) => ({ id: item }));
    } else if (key === "crossSellIds" || key === "upsellIds") {
      body[snake(key)] = idsOf(String(value), key, operation);
    } else if (key === "parentId") {
      const parent = intOf(String(value), key, operation);
      if (parent !== undefined) body.parent_id = parent;
    } else {
      body[snake(key)] = value;
    }
  }
  return body;
}

/** The order fields that are not lines. The IDs are numbers. */
function orderBody(fields: Row, operation: string): Row {
  const body: Row = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (key === "customerId" || key === "parentId") {
      const number = intOf(String(value), key, operation);
      if (number !== undefined) body[snake(key)] = number;
    } else if (key === "paymentMethodId") {
      body.payment_method = value;
    } else if (key === "paymentMethodTitle") {
      body.payment_method_title = value;
    } else {
      body[snake(key)] = value;
    }
  }
  return body;
}

/** A line of an order, with its own metadata. */
const lineOf = (line: Row): Row => snaked(line);

/** The address, line, and metadata parts that create and update of an order share. */
function orderParts(c: WooCommerceConfig): Row {
  const body: Row = {};
  if (hasKeys(c.billing)) body.billing = snaked(c.billing);
  if (hasKeys(c.shipping)) body.shipping = snaked(c.shipping);
  if (c.couponLines?.length) body.coupon_lines = c.couponLines.map(lineOf);
  if (c.feeLines?.length) body.fee_lines = c.feeLines.map(lineOf);
  if (c.lineItems?.length) body.line_items = c.lineItems.map(lineOf);
  if (c.metadata?.length) body.meta_data = c.metadata;
  if (c.shippingLines?.length) body.shipping_lines = c.shippingLines.map(lineOf);
  return body;
}

/** The query of a list call. Empty values are left out. */
const queryOf = (entries: Record<string, string | number | boolean | undefined>) => {
  const query: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value === undefined || value === "" || value === false) continue;
    query[key] = value;
  }
  return query;
};

/** The call for the config of the node. It makes no request. */
export function buildRequest(c: WooCommerceConfig): WooRequest {
  const operation = `${c.resource} ${c.operation}`;

  if (c.resource === "customer") {
    switch (c.operation) {
      case "create":
        return {
          call: {
            method: "POST",
            path: "/customers",
            body: { email: need(c.email, "email", operation), ...c.customerAdditionalFields },
          },
        };
      case "delete":
        // Customers have no trash, so the call must force the delete.
        return {
          call: {
            method: "DELETE",
            path: `/customers/${id(c.customerId, "customerId", operation)}`,
            query: { force: true },
          },
        };
      case "get":
        return {
          call: { method: "GET", path: `/customers/${id(c.customerId, "customerId", operation)}` },
        };
      case "getAll":
        return {
          list: true,
          call: { method: "GET", path: "/customers", query: queryOf({ ...c.customerFilters }) },
        };
      case "update":
        return {
          call: {
            method: "PUT",
            path: `/customers/${id(c.customerId, "customerId", operation)}`,
            body: { ...c.customerUpdateFields },
          },
        };
    }
  }

  if (c.resource === "product") {
    switch (c.operation) {
      case "create":
      case "update": {
        const fields = c.operation === "create" ? c.productAdditionalFields : c.productUpdateFields;
        const body = productBody(
          c.operation === "create" ? { name: need(c.name, "name", operation), ...fields } : fields,
          operation,
        );
        // The fields from the lists win over the old text fields in the collections.
        if (c.categories) {
          body.categories = idsOf(c.categories.join(","), "categories", operation).map((item) => ({
            id: item,
          }));
        }
        if (c.tags) {
          body.tags = idsOf(c.tags.join(","), "tags", operation).map((item) => ({ id: item }));
        }
        if (hasKeys(c.dimensions)) body.dimensions = snaked(c.dimensions);
        if (c.images?.length) body.images = c.images;
        if (c.metadata?.length) body.meta_data = c.metadata;
        return c.operation === "create"
          ? { call: { method: "POST", path: "/products", body } }
          : {
              call: {
                method: "PUT",
                path: `/products/${id(c.productId, "productId", operation)}`,
                body,
              },
            };
      }
      case "delete":
        return {
          call: {
            method: "DELETE",
            path: `/products/${id(c.productId, "productId", operation)}`,
            query: { force: true },
          },
        };
      case "get":
        return {
          call: { method: "GET", path: `/products/${id(c.productId, "productId", operation)}` },
        };
      case "getAll": {
        const o = c.productOptions;
        return {
          list: true,
          call: {
            method: "GET",
            path: "/products",
            query: queryOf({
              after: o.after,
              before: o.before,
              category: c.category || o.category,
              context: o.context,
              featured: o.featured,
              max_price: o.maxPrice,
              min_price: o.minPrice,
              order: o.order,
              orderby: o.orderBy,
              search: o.search,
              sku: o.sku,
              slug: o.slug,
              status: o.status,
              stock_status: o.stockStatus,
              tag: c.tag || o.tag,
              tax_class: o.taxClass,
              type: o.type,
            }),
          },
        };
      }
    }
  }

  switch (c.operation) {
    case "create":
      return {
        call: {
          method: "POST",
          path: "/orders",
          body: { ...orderBody(c.orderAdditionalFields, operation), ...orderParts(c) },
        },
      };
    case "update":
      return {
        call: {
          method: "PUT",
          path: `/orders/${id(c.orderId, "orderId", operation)}`,
          body: { ...orderBody(c.orderUpdateFields, operation), ...orderParts(c) },
        },
      };
    case "delete":
      return {
        call: {
          method: "DELETE",
          path: `/orders/${id(c.orderId, "orderId", operation)}`,
          query: { force: true },
        },
      };
    case "get":
      return { call: { method: "GET", path: `/orders/${id(c.orderId, "orderId", operation)}` } };
    case "getAll": {
      const o = c.orderOptions;
      return {
        list: true,
        call: {
          method: "GET",
          path: "/orders",
          query: queryOf({
            after: o.after,
            before: o.before,
            customer: intOf(o.customer, "customer", operation),
            dp: o.decimalPoints,
            product: intOf(o.product, "product", operation),
            order: o.order,
            orderby: o.orderBy,
            search: o.search,
            status: o.status,
          }),
        },
      };
    }
  }
}
