// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import substack from "./node";

export const nodes: NodeDefinition[] = [substack];
export const credentialTypes: CredentialTypeDefinition[] = [];
