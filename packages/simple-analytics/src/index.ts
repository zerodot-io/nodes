// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { simpleAnalyticsCredential } from "./credential";
import simpleAnalytics from "./node";

export const nodes: NodeDefinition[] = [simpleAnalytics];
export const credentialTypes: CredentialTypeDefinition[] = [simpleAnalyticsCredential];
