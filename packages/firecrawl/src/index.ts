// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { firecrawlCredential } from "./credential";
import firecrawl from "./node";

export const nodes: NodeDefinition[] = [firecrawl];
export const credentialTypes: CredentialTypeDefinition[] = [firecrawlCredential];
