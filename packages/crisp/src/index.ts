// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { crispCredential } from "./credential";
import crisp from "./node";

export const nodes: NodeDefinition[] = [crisp];
export const credentialTypes: CredentialTypeDefinition[] = [crispCredential];
