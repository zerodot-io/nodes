// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { trelloCredential } from "./credential";
import trello from "./node";

export const nodes: NodeDefinition[] = [trello];
export const credentialTypes: CredentialTypeDefinition[] = [trelloCredential];
