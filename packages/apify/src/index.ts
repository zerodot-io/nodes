// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { apifyApiCredential, apifyOAuth2Credential } from "./credential";
import apify from "./node";
import apifyTrigger from "./trigger";

export const nodes: NodeDefinition[] = [apifyTrigger, apify];
export const credentialTypes: CredentialTypeDefinition[] = [
  apifyApiCredential,
  apifyOAuth2Credential,
];
