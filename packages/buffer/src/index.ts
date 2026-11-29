// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { bufferCredential } from "./credential";
import buffer from "./node";

export const nodes: NodeDefinition[] = [buffer];
export const credentialTypes: CredentialTypeDefinition[] = [bufferCredential];
