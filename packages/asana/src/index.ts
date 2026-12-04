// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { asanaOAuth2Credential, asanaPatCredential } from "./credential";
import asana from "./node";

export const nodes: NodeDefinition[] = [asana];
export const credentialTypes: CredentialTypeDefinition[] = [
  asanaPatCredential,
  asanaOAuth2Credential,
];
