// SPDX-License-Identifier: AGPL-3.0-only
import { type ConvexFunctionKind, parseArgs } from "./api";
import type { ConvexConfig } from "./config";

export type ConvexRequest = {
  kind: ConvexFunctionKind;
  path: string;
  args: Record<string, unknown>;
};

const KIND_OF: Record<string, ConvexFunctionKind> = {
  "function.runQuery": "query",
  "function.runMutation": "mutation",
  "function.runAction": "action",
};

/** The Convex request for one operation, without the network. */
export function buildRequest(config: ConvexConfig): ConvexRequest {
  const op = `${config.resource}.${config.operation}`;
  const kind = KIND_OF[op];
  if (!kind) {
    throw new Error(`Unknown Convex operation "${op}"`);
  }
  const path = config.path.trim();
  if (!path) {
    throw new Error(`Convex ${op} needs "path"`);
  }
  return {
    kind,
    path,
    args: parseArgs(config.args),
  };
}
