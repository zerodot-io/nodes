// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { teamsOAuth2Credential } from "./credential";
import microsoftTeams from "./node";

export const nodes: NodeDefinition[] = [microsoftTeams];
export const credentialTypes: CredentialTypeDefinition[] = [teamsOAuth2Credential];
