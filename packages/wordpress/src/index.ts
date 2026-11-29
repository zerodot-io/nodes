// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { wordpressCredential } from "./credential";
import wordpress from "./node";

export const nodes: NodeDefinition[] = [wordpress];
export const credentialTypes: CredentialTypeDefinition[] = [wordpressCredential];
