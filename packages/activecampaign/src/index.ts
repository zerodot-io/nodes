// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { activecampaignCredential } from "./credential";
import activecampaign from "./node";

export const nodes: NodeDefinition[] = [activecampaign];
export const credentialTypes: CredentialTypeDefinition[] = [activecampaignCredential];
