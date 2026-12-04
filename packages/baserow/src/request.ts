// SPDX-License-Identifier: AGPL-3.0-only
import type { BaserowRequest } from "./api";
import type { BaserowConfig } from "./config";

function requiredNumber(value: number | undefined, name: string, op: string): number {
  if (value === undefined) throw new Error(`"${name}" is required for ${op}`);
  return value;
}

/** The Baserow API request for one operation, without the network. */
export function buildRequest(config: BaserowConfig): BaserowRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "table.list":
      return { method: "GET", path: "/api/database/tables/all-tables/" };
    case "field.list": {
      const tableId = requiredNumber(config.tableId, "tableId", op);
      return { method: "GET", path: `/api/database/fields/table/${tableId}/` };
    }
    case "row.list": {
      const tableId = requiredNumber(config.tableId, "tableId", op);
      return {
        method: "GET",
        path: `/api/database/rows/table/${tableId}/`,
        query: {
          page: config.page,
          size: config.size,
          search: config.search,
          order_by: config.orderBy,
          filter_type: config.filterType,
          user_field_names: config.userFieldNames || undefined,
          view_id: config.viewId,
        },
      };
    }
    case "row.get": {
      const tableId = requiredNumber(config.tableId, "tableId", op);
      const rowId = requiredNumber(config.rowId, "rowId", op);
      return {
        method: "GET",
        path: `/api/database/rows/table/${tableId}/${rowId}/`,
        query: {
          user_field_names: config.userFieldNames || undefined,
        },
      };
    }
    case "row.create": {
      const tableId = requiredNumber(config.tableId, "tableId", op);
      if (config.data === undefined) throw new Error(`"data" is required for ${op}`);
      return {
        method: "POST",
        path: `/api/database/rows/table/${tableId}/`,
        query: {
          user_field_names: config.userFieldNames || undefined,
          send_webhook_events: config.sendWebhookEvents,
        },
        body: config.data,
      };
    }
    case "row.update": {
      const tableId = requiredNumber(config.tableId, "tableId", op);
      const rowId = requiredNumber(config.rowId, "rowId", op);
      if (config.data === undefined) throw new Error(`"data" is required for ${op}`);
      return {
        method: "PATCH",
        path: `/api/database/rows/table/${tableId}/${rowId}/`,
        query: {
          user_field_names: config.userFieldNames || undefined,
          send_webhook_events: config.sendWebhookEvents,
        },
        body: config.data,
      };
    }
    case "row.delete": {
      const tableId = requiredNumber(config.tableId, "tableId", op);
      const rowId = requiredNumber(config.rowId, "rowId", op);
      return {
        method: "DELETE",
        path: `/api/database/rows/table/${tableId}/${rowId}/`,
        query: {
          send_webhook_events: config.sendWebhookEvents,
        },
      };
    }
  }

  throw new Error(`Unknown Baserow operation "${op}"`);
}
