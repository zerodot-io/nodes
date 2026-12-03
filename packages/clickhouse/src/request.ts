// SPDX-License-Identifier: AGPL-3.0-only
import type { ClickHouseRequest } from "./api";
import type { ClickHouseConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`ClickHouse ${operation} needs "${name}"`);
  return trimmed;
};

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The ClickHouse HTTP request for one operation, without the network. */
export function buildRequest(config: ClickHouseConfig): ClickHouseRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "query.execute":
      return {
        query: need(config.query, "query", op),
        database: optionalString(config.database),
      };
    case "database.list":
      return {
        query: "SHOW DATABASES",
      };
    case "table.list": {
      const database = optionalString(config.database);
      return {
        query: database ? `SHOW TABLES FROM ${quoteIdentifier(database)}` : "SHOW TABLES",
        ...(database ? { database } : {}),
      };
    }
  }

  throw new Error(`Unknown ClickHouse operation "${op}"`);
}

/** Quote an identifier for use in a ClickHouse query. */
function quoteIdentifier(value: string): string {
  return `\`${value.replace(/\\/g, "\\\\").replace(/`/g, "\\`")}\``;
}
