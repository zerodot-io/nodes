// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, type NodeDefinition } from "@zerodot/node-sdk";
import { DATAFORSEO_CREDENTIAL, dataForSeoAccess, runRequest } from "./api";
import { actionLabel, buildConfig, defaultConfigOf } from "./config";
import { DATAFORSEO_ICON } from "./icon";
import { buildRequest } from "./request";
import type { ApiSpec } from "./spec";

/** Makes the node of one API from its table. */
export function makeNode(spec: ApiSpec, description: string): NodeDefinition {
  const config = buildConfig(spec);
  return defineNode({
    type: spec.type,
    label: spec.label,
    description,
    category: "integration",
    app: "DataForSEO",
    actions: spec.operations.map((op) => ({
      label: actionLabel(spec, op.value),
      config: op.resource
        ? { resource: op.resource, operation: op.value }
        : { operation: op.value },
    })),
    icon: "Search01Icon",
    iconUrl: DATAFORSEO_ICON,
    config,
    defaultConfig: defaultConfigOf(spec),
    credentialTypes: [DATAFORSEO_CREDENTIAL],
    ports: { in: ["in"], out: ["out"] },
    subtitle: (current) =>
      typeof current.operation === "string"
        ? spec.resources
          ? `${String(current.resource ?? "")}: ${current.operation}`
          : current.operation
        : undefined,
    async run({ config: current, credential, signal }) {
      const access = dataForSeoAccess(credential);
      const plan = buildRequest(spec, current);
      const timeoutMs = typeof current.timeoutMs === "number" ? current.timeoutMs : 30_000;
      const data = await runRequest(access, plan, { signal, timeoutMs });
      return { port: "out", data };
    },
  });
}
