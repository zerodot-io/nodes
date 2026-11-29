// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { postBridgeCredential } from "./credential";
import postBridgeNode from "./node";

export const nodes: NodeDefinition[] = [postBridgeNode];
export const credentialTypes: CredentialTypeDefinition[] = [postBridgeCredential];
