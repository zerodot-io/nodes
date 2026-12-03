// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { yourlsCredential } from "./credential";
import yourls from "./node";

export const nodes: NodeDefinition[] = [yourls];
export const credentialTypes: CredentialTypeDefinition[] = [yourlsCredential];
