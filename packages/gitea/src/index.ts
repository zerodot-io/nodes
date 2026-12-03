// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { giteaCredential } from "./credential";
import gitea from "./node";

export const nodes: NodeDefinition[] = [gitea];
export const credentialTypes: CredentialTypeDefinition[] = [giteaCredential];
