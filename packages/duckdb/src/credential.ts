// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { DUCKDB_ICON } from "./icon";

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

export const duckdbCredential: CredentialTypeDefinition = {
  type: "duckdb",
  label: "DuckDB",
  // The file path, or :memory: for a temporary in-memory database.
  fields: z.object({
    path: z.string().optional().meta({ placeholder: ":memory:" }),
  }),
  secretFields: [],
  icon: "Database01Icon",
  iconUrl: DUCKDB_ICON,
  async test(credential) {
    const { DuckDBInstance } = await import("@duckdb/node-api");
    const path = text(credential.data.path) ?? ":memory:";
    const instance = await DuckDBInstance.create(path);
    const connection = await instance.connect();
    try {
      await connection.runAndReadAll("SELECT 1");
    } finally {
      connection.disconnectSync();
      instance.closeSync();
    }
  },
};
