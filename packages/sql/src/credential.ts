// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { SQL_ICON } from "./icon";
import {
  loadMysql,
  loadPostgres,
  mysqlOptions,
  postgresOptions,
  SQL_CREDENTIAL_TYPE,
  sqlDriver,
} from "./sql";

export const sqlCredential: CredentialTypeDefinition = {
  type: SQL_CREDENTIAL_TYPE,
  label: "SQL connection",
  fields: z
    .object({
      driver: z.enum(["postgres", "mysql"]).meta({
        title: "Driver",
        labels: { postgres: "Postgres", mysql: "MySQL" },
        hints: {
          postgres: "Connect to a PostgreSQL database",
          mysql: "Connect to a MySQL database",
        },
      }),
      connectionString: z.string().min(1).optional().meta({
        title: "Connection String",
        description:
          "Optional database connection string. If set, it can be used instead of host, port, database, user, and password.",
      }),
      host: z.string().min(1).optional().meta({
        title: "Host",
        placeholder: "db.example.com",
      }),
      port: z
        .string()
        .regex(/^\d{1,5}$/, "Not a port number")
        .optional()
        .meta({ title: "Port", placeholder: "5432 or 3306" }),
      database: z.string().min(1).optional().meta({
        title: "Database",
        placeholder: "my_database",
      }),
      user: z.string().min(1).optional().meta({
        title: "User",
        placeholder: "db_user",
      }),
      password: z.string().min(1).optional().meta({ title: "Password" }),
      ssl: z
        .enum(["disable", "require"])
        .optional()
        .meta({
          title: "SSL",
          labels: { disable: "Disable", require: "Require" },
          hints: {
            disable: "Do not use TLS",
            require: "Use TLS and verify the server certificate",
          },
        }),
      allowUnauthorizedCerts: z
        .enum(["true", "false"])
        .optional()
        .meta({
          title: "Ignore SSL Issues",
          labels: { true: "true", false: "false" },
          description:
            "Connect with TLS without verifying the server certificate. Use only when you trust the network.",
        }),
    })
    .superRefine((data, context) => {
      const hasConnectionString =
        typeof data.connectionString === "string" && data.connectionString.trim() !== "";
      const hasHost = typeof data.host === "string" && data.host.trim() !== "";
      if (!hasConnectionString && !hasHost) {
        context.addIssue({
          code: "custom",
          path: ["host"],
          message: 'Provide a "host" or a "connectionString"',
        });
      }
    }),
  secretFields: ["password", "connectionString"],
  icon: "Database01Icon",
  iconUrl: SQL_ICON,
  async test(credential) {
    const driver = sqlDriver(credential);
    if (driver === "postgres") {
      const postgres = await loadPostgres();
      const args = postgresOptions(credential, { timeoutMs: 10_000 });
      const sql = args.connectionString
        ? postgres(args.connectionString, args.options)
        : postgres(args.options);
      try {
        await sql`select 1`;
      } finally {
        await sql.end({ timeout: 1 });
      }
      return;
    }

    const mysql = await loadMysql();
    const options = mysqlOptions(credential, { timeoutMs: 10_000 });
    const connection =
      typeof options === "string"
        ? await mysql.createConnection(options)
        : await mysql.createConnection(options);
    try {
      await connection.query("SELECT 1");
    } finally {
      await connection.end().catch(() => connection.destroy());
    }
  },
};
