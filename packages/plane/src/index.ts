// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { planeCredential } from "./credential";
import plane from "./node";

export const nodes: NodeDefinition[] = [plane];
export const credentialTypes: CredentialTypeDefinition[] = [planeCredential];
