// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { homeAssistantCredential } from "./credential";
import homeAssistant from "./node";

export const nodes: NodeDefinition[] = [homeAssistant];
export const credentialTypes: CredentialTypeDefinition[] = [homeAssistantCredential];
