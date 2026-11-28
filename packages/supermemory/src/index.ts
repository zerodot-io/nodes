// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { supermemoryCredential } from "./credential";
import supermemoryMemoryNode from "./memory";
import supermemoryNode from "./node";

export const nodes: NodeDefinition[] = [supermemoryNode, supermemoryMemoryNode];
export const credentialTypes: CredentialTypeDefinition[] = [supermemoryCredential];
