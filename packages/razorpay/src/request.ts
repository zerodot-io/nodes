// SPDX-License-Identifier: AGPL-3.0-only
import type { RazorpayRequest } from "./api";
import type { RazorpayConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Razorpay ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const pagination = (config: RazorpayConfig): Record<string, string | number | undefined> => {
  const query: Record<string, string | number | undefined> = {};
  if (config.count !== undefined) query.count = config.count;
  if (config.skip !== undefined) query.skip = config.skip;
  return query;
};

/** The Razorpay API request for one operation, without the network. */
export function buildRequest(config: RazorpayConfig): RazorpayRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "payment.capture": {
      if (config.amount === undefined) throw new Error(`Razorpay ${op} needs "amount"`);
      return {
        method: "POST",
        path: `/payments/${id(config.paymentId, "paymentId", op)}/capture`,
        body: {
          amount: config.amount,
          currency: need(config.currency, "currency", op),
        },
      };
    }
    case "payment.get":
      return {
        method: "GET",
        path: `/payments/${id(config.paymentId, "paymentId", op)}`,
      };
    case "payment.getMany": {
      const query = pagination(config);
      if (config.from !== undefined) query.from = config.from;
      if (config.to !== undefined) query.to = config.to;
      return { method: "GET", path: "/payments", query };
    }

    case "order.create": {
      if (config.amount === undefined) throw new Error(`Razorpay ${op} needs "amount"`);
      const body: Record<string, unknown> = {
        amount: config.amount,
        currency: need(config.currency, "currency", op),
      };
      const receipt = optionalString(config.receipt);
      if (receipt !== undefined) body.receipt = receipt;
      if (config.notes && Object.keys(config.notes).length > 0) body.notes = config.notes;
      return { method: "POST", path: "/orders", body };
    }
    case "order.get":
      return { method: "GET", path: `/orders/${id(config.orderId, "orderId", op)}` };
    case "order.getMany":
      return { method: "GET", path: "/orders", query: pagination(config) };

    case "refund.create": {
      const body: Record<string, unknown> = {};
      if (config.amount !== undefined) body.amount = config.amount;
      if (config.speed !== undefined) body.speed = config.speed;
      const receipt = optionalString(config.receipt);
      if (receipt !== undefined) body.receipt = receipt;
      if (config.notes && Object.keys(config.notes).length > 0) body.notes = config.notes;
      return {
        method: "POST",
        path: `/payments/${id(config.paymentId, "paymentId", op)}/refund`,
        body,
      };
    }
    case "refund.get":
      return { method: "GET", path: `/refunds/${id(config.refundId, "refundId", op)}` };
    case "refund.getMany":
      return { method: "GET", path: "/refunds", query: pagination(config) };

    case "customer.create": {
      const body: Record<string, unknown> = {
        name: need(config.name, "name", op),
        contact: need(config.contact, "contact", op),
        email: need(config.email, "email", op),
      };
      if (config.failExisting !== undefined) body.fail_existing = config.failExisting ? 1 : 0;
      if (config.notes && Object.keys(config.notes).length > 0) body.notes = config.notes;
      return { method: "POST", path: "/customers", body };
    }
    case "customer.get":
      return { method: "GET", path: `/customers/${id(config.customerId, "customerId", op)}` };
    case "customer.getMany":
      return { method: "GET", path: "/customers", query: pagination(config) };

    case "invoice.create": {
      if (!config.lineItems?.length) {
        throw new Error(`Razorpay ${op} needs at least one "lineItems" entry`);
      }
      const body: Record<string, unknown> = {
        type: "invoice",
        line_items: config.lineItems.map((item) => {
          const mapped: Record<string, unknown> = {
            name: item.name,
            amount: item.amount,
            quantity: item.quantity,
          };
          const description = optionalString(item.description);
          if (description !== undefined) mapped.description = description;
          return mapped;
        }),
      };
      const customerId = optionalString(config.customerId);
      if (customerId !== undefined) {
        body.customer_id = customerId;
      } else {
        body.customer = {
          name: need(config.customerName, "customerName", op),
          email: need(config.customerEmail, "customerEmail", op),
          ...(optionalString(config.customerContact)
            ? { contact: optionalString(config.customerContact) }
            : {}),
        };
      }
      const currency = optionalString(config.currency);
      if (currency !== undefined) body.currency = currency;
      return { method: "POST", path: "/invoices", body };
    }
    case "invoice.get":
      return { method: "GET", path: `/invoices/${id(config.invoiceId, "invoiceId", op)}` };
    case "invoice.getMany":
      return { method: "GET", path: "/invoices", query: pagination(config) };
    case "invoice.issue":
      return { method: "POST", path: `/invoices/${id(config.invoiceId, "invoiceId", op)}/issue` };
    case "invoice.cancel":
      return { method: "POST", path: `/invoices/${id(config.invoiceId, "invoiceId", op)}/cancel` };
  }

  throw new Error(`Unknown Razorpay operation "${op}"`);
}
