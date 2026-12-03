// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { cloudflareCredential } from "./credential";
import cloudflare from "./node";

export const nodes: NodeDefinition[] = [cloudflare];
export const credentialTypes: CredentialTypeDefinition[] = [cloudflareCredential];
