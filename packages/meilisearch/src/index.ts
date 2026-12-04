// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { meilisearchCredential } from "./credential";
import meilisearch from "./node";

export const nodes: NodeDefinition[] = [meilisearch];
export const credentialTypes: CredentialTypeDefinition[] = [meilisearchCredential];
