// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { gitlabCredential } from "./credential";
import gitlab from "./node";

export const nodes: NodeDefinition[] = [gitlab];
export const credentialTypes: CredentialTypeDefinition[] = [gitlabCredential];
