// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { mem0Credential } from "./credential";
import mem0MemoryNode from "./memory";
import mem0Node from "./node";

export const nodes: NodeDefinition[] = [mem0Node, mem0MemoryNode];
export const credentialTypes: CredentialTypeDefinition[] = [mem0Credential];
