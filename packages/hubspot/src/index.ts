// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import {
  hubspotDeveloperCredential,
  hubspotOAuth2Credential,
  hubspotTokenCredential,
} from "./credential";
import hubspot from "./node";
import hubspotTrigger from "./trigger";

export const nodes: NodeDefinition[] = [hubspotTrigger, hubspot];
export const credentialTypes: CredentialTypeDefinition[] = [
  hubspotTokenCredential,
  hubspotOAuth2Credential,
  hubspotDeveloperCredential,
];
