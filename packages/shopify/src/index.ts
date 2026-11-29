// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import {
  shopifyAccessTokenCredential,
  shopifyApiKeyCredential,
  shopifyOAuth2Credential,
} from "./credential";
import shopify from "./node";
import shopifyTrigger from "./trigger";

export const nodes: NodeDefinition[] = [shopifyTrigger, shopify];
export const credentialTypes: CredentialTypeDefinition[] = [
  shopifyAccessTokenCredential,
  shopifyApiKeyCredential,
  shopifyOAuth2Credential,
];
