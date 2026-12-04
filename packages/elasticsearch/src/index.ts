// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { elasticsearchCredential } from "./credential";
import elasticsearch from "./node";

export const nodes: NodeDefinition[] = [elasticsearch];
export const credentialTypes: CredentialTypeDefinition[] = [elasticsearchCredential];
