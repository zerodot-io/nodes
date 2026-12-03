// SPDX-License-Identifier: AGPL-3.0-only
import type { HomeAssistantRequest } from "./api";
import type { HomeAssistantConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Home Assistant ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const parseObject = (
  value: string | undefined,
  name: string,
  operation: string,
): Record<string, unknown> | undefined => {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`Home Assistant ${operation} needs "${name}" to be valid JSON`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Home Assistant ${operation} needs "${name}" to be a JSON object`);
  }
  return parsed as Record<string, unknown>;
};

/** The Home Assistant API request for one operation, without the network. */
export function buildRequest(config: HomeAssistantConfig): HomeAssistantRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "state.get":
      return {
        method: "GET",
        path: `/api/states/${id(config.entityId, "entityId", op)}`,
      };
    case "state.getMany":
      return {
        method: "GET",
        path: "/api/states",
      };
    case "service.call":
      return {
        method: "POST",
        path: `/api/services/${id(config.domain, "domain", op)}/${id(config.service, "service", op)}`,
        body: parseObject(config.serviceData, "serviceData", op),
      };
    case "service.getMany":
      return {
        method: "GET",
        path: "/api/services",
      };
    case "event.fire":
      return {
        method: "POST",
        path: `/api/events/${id(config.eventType, "eventType", op)}`,
        body: parseObject(config.eventData, "eventData", op),
      };
    case "template.render":
      return {
        method: "POST",
        path: "/api/template",
        body: { template: need(config.template, "template", op) },
      };
  }

  throw new Error(`Unknown Home Assistant operation "${op}"`);
}
