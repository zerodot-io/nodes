// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { postizCredential } from "./credential";
import postiz from "./node";

export const nodes: NodeDefinition[] = [postiz];
export const credentialTypes: CredentialTypeDefinition[] = [postizCredential];
