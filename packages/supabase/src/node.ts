// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callSupabase, SUPABASE_CREDENTIAL, supabaseAccess } from "./api";
import { supabaseConfig } from "./config";
import { SUPABASE_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "supabase.api",
  label: "Supabase",
  description: "Query and manage rows in Supabase tables through the REST API",
  category: "integration",
  app: "Supabase",
  actions: [
    { label: "Get many rows", config: { resource: "row", operation: "getMany" } },
    { label: "Get rows", config: { resource: "row", operation: "get" } },
    { label: "Create rows", config: { resource: "row", operation: "create" } },
    { label: "Update rows", config: { resource: "row", operation: "update" } },
    { label: "Delete rows", config: { resource: "row", operation: "delete" } },
  ],
  icon: "Database01Icon",
  iconUrl: SUPABASE_ICON,
  config: supabaseConfig,
  defaultConfig: {
    resource: "row",
    operation: "getMany",
    table: "",
    select: "*",
    timeoutMs: 30_000,
  },
  credentialTypes: [SUPABASE_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.table === "string" && config.table !== ""
      ? `${String(config.operation ?? "getMany")}: ${config.table}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = supabaseAccess(credential);
    const request = buildRequest(config);
    const data = await callSupabase(access, request, { signal, timeoutMs: config.timeoutMs });
    return { port: "out", data: data ?? { success: true } };
  },
});
