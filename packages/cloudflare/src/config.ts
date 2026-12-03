// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["zone", "dnsRecord"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  zone: ["list", "get"],
  dnsRecord: ["list", "create", "update", "delete"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const cloudflareConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("zone")
      .meta({
        labels: { zone: "Zone", dnsRecord: "DNS Record" },
        hints: {
          zone: "List or get zones in your Cloudflare account",
          dnsRecord: "List, create, update, or delete DNS records in a zone",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("list")
      .meta({
        labels: {
          list: "List",
          get: "Get",
          create: "Create",
          update: "Update",
          delete: "Delete",
        },
      }),
    zoneId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["zone"], operation: ["get"] },
          { resource: ["dnsRecord"], operation: ["list", "create", "update", "delete"] },
        ],
        title: "Zone ID",
        description: "The Cloudflare zone ID",
        requiredWhenShown: true,
      }),
    recordId: z
      .string()
      .optional()
      .meta({
        ...on("dnsRecord", "update", "delete"),
        title: "Record ID",
        description: "The DNS record ID",
        requiredWhenShown: true,
      }),
    name: z
      .string()
      .optional()
      .meta({
        ...on("dnsRecord", "create", "update"),
        title: "Name",
        description: "The DNS record name, such as example.com or www",
        requiredWhen: { operation: ["create"] },
      }),
    recordType: z
      .string()
      .optional()
      .meta({
        ...on("dnsRecord", "create", "update"),
        title: "Type",
        description: "The DNS record type, such as A, AAAA, CNAME, TXT, or MX",
        requiredWhen: { operation: ["create"] },
      }),
    content: z
      .string()
      .optional()
      .meta({
        ...on("dnsRecord", "create", "update"),
        title: "Content",
        description: "The DNS record content, such as an IP address or hostname",
        requiredWhen: { operation: ["create"] },
      }),
    ttl: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on("dnsRecord", "create", "update"),
        title: "TTL",
        description: "Time to live in seconds. Use 1 for automatic",
      }),
    proxied: z
      .boolean()
      .optional()
      .meta({
        ...on("dnsRecord", "create", "update"),
        title: "Proxied",
        description: "Whether Cloudflare proxies the record",
      }),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .meta({
        ...on(["zone", "dnsRecord"], "list"),
        title: "Page",
        description: "Page number to return",
      }),
    perPage: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        ...on(["zone", "dnsRecord"], "list"),
        title: "Per Page",
        description: "Number of results per page (1-100)",
      }),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
  })
  .superRefine((config, context) => {
    const operations: readonly string[] = OPERATIONS_OF[config.resource];
    if (!operations.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}"`,
      });
    }
  });

export type CloudflareConfig = z.output<typeof cloudflareConfig>;
