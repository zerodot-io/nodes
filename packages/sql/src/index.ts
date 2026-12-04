// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { sqlCredential } from "./credential";
import sql from "./node";

export const nodes: NodeDefinition[] = [sql];
export const credentialTypes: CredentialTypeDefinition[] = [sqlCredential];
