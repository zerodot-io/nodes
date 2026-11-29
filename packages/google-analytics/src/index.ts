// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { analyticsOAuth2Credential } from "./credential";
import googleAnalytics from "./node";

export const nodes: NodeDefinition[] = [googleAnalytics];
export const credentialTypes: CredentialTypeDefinition[] = [analyticsOAuth2Credential];
