// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { ukCredential } from "./credential";
import uptimeKuma from "./node";

export const nodes: NodeDefinition[] = [uptimeKuma];
export const credentialTypes: CredentialTypeDefinition[] = [ukCredential];
