// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { nextcloudApiCredential, nextcloudOAuth2Credential } from "./credential";
import nextcloud from "./node";
import nextcloudTrigger from "./trigger";

export const nodes: NodeDefinition[] = [nextcloudTrigger, nextcloud];
export const credentialTypes: CredentialTypeDefinition[] = [
  nextcloudApiCredential,
  nextcloudOAuth2Credential,
];
