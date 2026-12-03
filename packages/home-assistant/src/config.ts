// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["state", "service", "event", "template"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  state: ["get", "getMany"],
  service: ["call", "getMany"],
  event: ["fire"],
  template: ["render"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const homeAssistantConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("state")
      .meta({
        labels: {
          state: "State",
          service: "Service",
          event: "Event",
          template: "Template",
        },
        hints: {
          state: "Get entity states",
          service: "Call or list services",
          event: "Fire events on the event bus",
          template: "Render Home Assistant templates",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("getMany")
      .meta({
        labels: {
          get: "Get",
          getMany: "Get Many",
          call: "Call",
          fire: "Fire",
          render: "Render",
        },
        hints: {
          get: "Get one state by entity ID",
          getMany: "Get all states or services",
          call: "Call a service",
          fire: "Fire an event",
          render: "Render a template",
        },
      }),
    entityId: z
      .string()
      .optional()
      .meta({
        ...on("state", "get"),
        title: "Entity ID",
        description: 'The entity ID, for example "light.living_room"',
        requiredWhenShown: true,
      }),
    domain: z
      .string()
      .optional()
      .meta({
        ...on("service", "call"),
        title: "Domain",
        description: 'The service domain, for example "light"',
        requiredWhenShown: true,
      }),
    service: z
      .string()
      .optional()
      .meta({
        ...on("service", "call"),
        title: "Service",
        description: 'The service name, for example "turn_on"',
        requiredWhenShown: true,
      }),
    serviceData: z
      .string()
      .optional()
      .meta({
        ...on("service", "call"),
        ui: "textarea",
        title: "Service Data",
        description: "Optional JSON object with service data",
      }),
    eventType: z
      .string()
      .optional()
      .meta({
        ...on("event", "fire"),
        title: "Event Type",
        description: 'The event type, for example "my_custom_event"',
        requiredWhenShown: true,
      }),
    eventData: z
      .string()
      .optional()
      .meta({
        ...on("event", "fire"),
        ui: "textarea",
        title: "Event Data",
        description: "Optional JSON object with event data",
      }),
    template: z
      .string()
      .optional()
      .meta({
        ...on("template", "render"),
        ui: "textarea",
        title: "Template",
        description:
          "The Home Assistant template to render, for example \"{{ states('sensor.time') }}\"",
        requiredWhenShown: true,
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

export type HomeAssistantConfig = z.output<typeof homeAssistantConfig>;
