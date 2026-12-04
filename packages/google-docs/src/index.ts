// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { docsOAuth2Credential, docsServiceAccountCredential } from "./credential";
import googleDocs from "./node";

export const nodes: NodeDefinition[] = [googleDocs];
export const credentialTypes: CredentialTypeDefinition[] = [
  docsOAuth2Credential,
  docsServiceAccountCredential,
];
