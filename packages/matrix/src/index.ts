// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { matrixCredential } from "./credential";
import matrix from "./node";

export const nodes: NodeDefinition[] = [matrix];
export const credentialTypes: CredentialTypeDefinition[] = [matrixCredential];
