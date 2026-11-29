// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { mailcheapCredential } from "./credential";
import mailcheap from "./node";

export const nodes: NodeDefinition[] = [mailcheap];
export const credentialTypes: CredentialTypeDefinition[] = [mailcheapCredential];
