// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { outlookOAuth2Credential } from "./credential";
import outlook from "./node";

export const nodes: NodeDefinition[] = [outlook];
export const credentialTypes: CredentialTypeDefinition[] = [outlookOAuth2Credential];
