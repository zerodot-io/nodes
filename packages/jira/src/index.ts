// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { jiraApiTokenCredential, jiraOAuth2Credential } from "./credential";
import jira from "./node";

export const nodes: NodeDefinition[] = [jira];
export const credentialTypes: CredentialTypeDefinition[] = [
  jiraApiTokenCredential,
  jiraOAuth2Credential,
];
