// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { onedriveOAuth2Credential } from "./credential";
import onedrive from "./node";

export const nodes: NodeDefinition[] = [onedrive];
export const credentialTypes: CredentialTypeDefinition[] = [onedriveOAuth2Credential];
