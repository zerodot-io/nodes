// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { redditCredential } from "./credential";
import reddit from "./node";

export const nodes: NodeDefinition[] = [reddit];
export const credentialTypes: CredentialTypeDefinition[] = [redditCredential];
