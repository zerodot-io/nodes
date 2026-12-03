// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { pinterestCredential } from "./credential";
import pinterest from "./node";

export const nodes: NodeDefinition[] = [pinterest];
export const credentialTypes: CredentialTypeDefinition[] = [pinterestCredential];
