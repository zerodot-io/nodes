// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { convexCredential } from "./credential";
import convex from "./node";

export const nodes: NodeDefinition[] = [convex];
export const credentialTypes: CredentialTypeDefinition[] = [convexCredential];
