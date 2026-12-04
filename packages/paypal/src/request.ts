// SPDX-License-Identifier: AGPL-3.0-only
import type { PayPalCall } from "./api";
import type { PaypalConfig } from "./config";

export type PayPalRequest = { call: PayPalCall };

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`PayPal ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must look like an ID. */
const idOf = (value: string | undefined, operation: string): string => {
  const text = need(value, "id", operation).trim();
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(text)) {
    throw new Error(`PayPal ${operation}: "id" is not a valid ID`);
  }
  return text;
};

/** Parse a JSON field value. */
export function jsonOf(value: string | undefined, name: string, operation: string): unknown {
  const raw = need(value, name, operation).trim();
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`PayPal ${operation}: "${name}" must be valid JSON`);
  }
}

function objectOf(
  value: string | undefined,
  name: string,
  operation: string,
): Record<string, unknown> {
  const parsed = jsonOf(value, name, operation);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`PayPal ${operation}: "${name}" must be a JSON object`);
  }
  return parsed as Record<string, unknown>;
}

function arrayOf(value: string | undefined, name: string, operation: string): unknown[] {
  const parsed = jsonOf(value, name, operation);
  if (!Array.isArray(parsed)) {
    throw new Error(`PayPal ${operation}: "${name}" must be a JSON array`);
  }
  return parsed;
}

/** The PayPal call for one operation, without the network. */
export function buildRequest(config: PaypalConfig): PayPalRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "order.create":
      return {
        call: {
          method: "POST",
          path: "/v2/checkout/orders",
          requestId: true,
          body: {
            intent: config.intent,
            purchase_units: arrayOf(config.purchaseUnits, "purchaseUnits", op),
          },
        },
      };
    case "order.get":
      return { call: { method: "GET", path: `/v2/checkout/orders/${idOf(config.id, op)}` } };
    case "order.capture":
      return {
        call: {
          method: "POST",
          path: `/v2/checkout/orders/${idOf(config.id, op)}/capture`,
          requestId: true,
        },
      };

    case "invoice.createDraft":
      return {
        call: {
          method: "POST",
          path: "/v2/invoicing/invoices",
          requestId: true,
          body: objectOf(config.invoice, "invoice", op),
        },
      };
    case "invoice.send":
      return {
        call: {
          method: "POST",
          path: `/v2/invoicing/invoices/${idOf(config.id, op)}/send`,
          requestId: true,
          body: { send_to_recipient: true },
        },
      };
    case "invoice.get":
      return {
        call: { method: "GET", path: `/v2/invoicing/invoices/${idOf(config.id, op)}` },
      };
    case "invoice.list":
      return {
        call: {
          method: "GET",
          path: "/v2/invoicing/invoices",
          query: {
            page: config.page,
            page_size: config.pageSize,
            total_required: config.totalRequired,
          },
        },
      };

    case "payout.createBatch":
      return {
        call: {
          method: "POST",
          path: "/v1/payments/payouts",
          requestId: true,
          body: {
            sender_batch_header: objectOf(config.senderBatchHeader, "senderBatchHeader", op),
            items: arrayOf(config.items, "items", op),
          },
        },
      };
    case "payout.getBatch":
      return {
        call: {
          method: "GET",
          path: `/v1/payments/payouts/${idOf(config.id, op)}`,
        },
      };
    case "payout.getItem":
      return {
        call: {
          method: "GET",
          path: `/v1/payments/payouts-item/${idOf(config.id, op)}`,
        },
      };
  }

  throw new Error(`Unknown PayPal operation "${op}"`);
}
