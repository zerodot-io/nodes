// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { salesforceOAuth2Credential } from "./credential";
import salesforce from "./node";

export const nodes: NodeDefinition[] = [salesforce];
export const credentialTypes: CredentialTypeDefinition[] = [salesforceOAuth2Credential];
