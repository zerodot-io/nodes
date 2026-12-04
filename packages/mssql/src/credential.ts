// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { MSSQL_ICON } from "./icon";
import { loadMssql, mssqlConfig } from "./mssql";

export const mssqlCredential: CredentialTypeDefinition = {
  type: "mssql",
  label: "MSSQL",
  // The usual Microsoft SQL Server settings. Empty means port 1433 and encrypt on. The form saves
  // text, so the switches are "true" or "false".
  fields: z.object({
    host: z.string().min(1).meta({ placeholder: "db.example.com" }),
    port: z
      .string()
      .regex(/^\d{1,5}$/, "Not a port number")
      .optional()
      .meta({ placeholder: "1433" }),
    database: z.string().min(1).optional().meta({ placeholder: "mydb" }),
    user: z.string().min(1).optional().meta({ placeholder: "sa" }),
    password: z.string().min(1).optional(),
    /** Encrypt the connection. */
    encrypt: z.enum(["true", "false"]).optional().default("true"),
    /** Encrypt the connection but do not check the certificate. */
    allowUnauthorizedCerts: z.enum(["true", "false"]).optional(),
  }),
  secretFields: ["password"],
  icon: "Database01Icon",
  iconUrl: MSSQL_ICON,
  async test(credential) {
    const sql = await loadMssql();
    const pool = new sql.ConnectionPool(mssqlConfig(credential));
    try {
      await pool.connect();
      await pool.request().query("SELECT 1");
    } finally {
      await pool.close().catch(() => undefined);
    }
  },
};
