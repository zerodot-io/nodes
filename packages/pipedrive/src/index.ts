// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { pipedriveCredential } from "./credential";
import pipedrive from "./node";

export const nodes: NodeDefinition[] = [pipedrive];
export const credentialTypes: CredentialTypeDefinition[] = [pipedriveCredential];
