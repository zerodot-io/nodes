// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["zone", "record"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  zone: ["getAll", "create", "getOptions", "delete"],
  record: ["add", "getMany"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const ZONE_TYPES = [
  "Primary",
  "Secondary",
  "Stub",
  "Forwarder",
  "SecondaryForwarder",
  "Catalog",
  "SecondaryCatalog",
] as const;

export const RECORD_TYPES = [
  "A",
  "AAAA",
  "NS",
  "CNAME",
  "PTR",
  "MX",
  "TXT",
  "SRV",
  "DNAME",
  "CAA",
  "ANAME",
  "FWD",
  "APP",
] as const;

export const technitiumDnsConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("zone")
      .meta({
        labels: {
          zone: "Zone",
          record: "Record",
        },
        hints: {
          zone: "List, create, inspect, or delete authoritative zones",
          record: "Add or get DNS records in a zone",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getAll")
      .meta({
        labels: {
          getAll: "Get All",
          create: "Create",
          getOptions: "Get Options",
          delete: "Delete",
          add: "Add",
          getMany: "Get Many",
        },
        hints: {
          getAll: "List all authoritative zones",
          create: "Create a new authoritative zone",
          getOptions: "Get zone options and info",
          delete: "Delete an authoritative zone",
          add: "Add a DNS record",
          getMany: "Get DNS records for a domain or zone",
        },
      }),
    zone: z
      .string()
      .optional()
      .meta({
        ...on("zone", "create", "getOptions", "delete"),
        title: "Zone",
        description: "The zone domain name, for example example.com",
        requiredWhenShown: true,
      }),
    zoneType: z
      .enum(ZONE_TYPES)
      .default("Primary")
      .meta({
        ...on("zone", "create"),
        title: "Zone Type",
        description: "The type of authoritative zone to create",
      }),
    primaryNameServerAddresses: z
      .string()
      .optional()
      .meta({
        ...on("zone", "create"),
        title: "Primary Name Server Addresses",
        description:
          "Comma-separated primary name server IP addresses or names. Used for Secondary, Stub, SecondaryForwarder, and SecondaryCatalog zones",
      }),
    domain: z
      .string()
      .optional()
      .meta({
        ...on("record", "add", "getMany"),
        title: "Domain",
        description: "The domain name for the record operation",
        requiredWhenShown: true,
      }),
    recordZone: z
      .string()
      .optional()
      .meta({
        ...on("record", "add", "getMany"),
        title: "Zone",
        description:
          "The authoritative zone name. When omitted, Technitium DNS uses the closest authoritative zone",
      }),
    recordType: z
      .enum(RECORD_TYPES)
      .default("A")
      .meta({
        ...on("record", "add"),
        title: "Record Type",
        description: "The DNS record type to add",
      }),
    ttl: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("record", "add"),
        title: "TTL",
        description: "Record TTL in seconds. When omitted, the server default is used",
      }),
    overwrite: z
      .boolean()
      .default(false)
      .meta({
        ...on("record", "add"),
        title: "Overwrite",
        description: "Overwrite the existing record set for the selected type",
      }),
    comments: z
      .string()
      .optional()
      .meta({
        ...on("record", "add"),
        ui: "textarea",
        title: "Comments",
        description: "Optional record comments",
      }),
    ipAddress: z
      .string()
      .optional()
      .meta({
        ...on("record", "add"),
        title: "IP Address",
        description: "IP address for A or AAAA records",
      }),
    cname: z
      .string()
      .optional()
      .meta({
        ...on("record", "add"),
        title: "CNAME",
        description: "Target domain name for CNAME records",
      }),
    nameServer: z
      .string()
      .optional()
      .meta({
        ...on("record", "add"),
        title: "Name Server",
        description: "Name server domain name for NS records",
      }),
    ptrName: z
      .string()
      .optional()
      .meta({
        ...on("record", "add"),
        title: "PTR Name",
        description: "Domain name for PTR records",
      }),
    exchange: z
      .string()
      .optional()
      .meta({
        ...on("record", "add"),
        title: "Exchange",
        description: "Exchange domain name for MX records",
      }),
    preference: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...on("record", "add"),
        title: "Preference",
        description: "Preference value for MX records",
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...on("record", "add"),
        ui: "textarea",
        title: "Text",
        description: "Text value for TXT records",
      }),
    listZone: z
      .boolean()
      .default(false)
      .meta({
        ...on("record", "getMany"),
        title: "List Zone",
        description: "List all records in the zone instead of only records for the domain",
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
    if (
      config.resource === "zone" &&
      ["create", "getOptions", "delete"].includes(config.operation)
    ) {
      if (!config.zone?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["zone"],
          message: `Zone ${config.operation} needs a zone name`,
        });
      }
    }
    if (config.resource === "record" && ["add", "getMany"].includes(config.operation)) {
      if (!config.domain?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["domain"],
          message: `Record ${config.operation} needs a domain`,
        });
      }
    }
    if (config.resource === "record" && config.operation === "add") {
      const type = config.recordType;
      if ((type === "A" || type === "AAAA") && !config.ipAddress?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["ipAddress"],
          message: `Record add ${type} needs an IP address`,
        });
      }
      if (type === "CNAME" && !config.cname?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["cname"],
          message: "Record add CNAME needs a CNAME",
        });
      }
      if (type === "NS" && !config.nameServer?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["nameServer"],
          message: "Record add NS needs a name server",
        });
      }
      if (type === "PTR" && !config.ptrName?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["ptrName"],
          message: "Record add PTR needs a PTR name",
        });
      }
      if (type === "MX") {
        if (!config.exchange?.trim()) {
          context.addIssue({
            code: "custom",
            path: ["exchange"],
            message: "Record add MX needs an exchange",
          });
        }
        if (config.preference === undefined) {
          context.addIssue({
            code: "custom",
            path: ["preference"],
            message: "Record add MX needs a preference",
          });
        }
      }
      if (type === "TXT" && !config.text?.trim()) {
        context.addIssue({ code: "custom", path: ["text"], message: "Record add TXT needs text" });
      }
    }
  });

export type TechnitiumDnsConfig = z.output<typeof technitiumDnsConfig>;
