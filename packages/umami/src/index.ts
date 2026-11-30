// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { umamiCredential } from "./credential";
import umami from "./node";

export const nodes: NodeDefinition[] = [umami];
export const credentialTypes: CredentialTypeDefinition[] = [umamiCredential];
