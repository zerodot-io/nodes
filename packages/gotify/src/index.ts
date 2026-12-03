// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { gotifyCredential } from "./credential";
import gotify from "./node";

export const nodes: NodeDefinition[] = [gotify];
export const credentialTypes: CredentialTypeDefinition[] = [gotifyCredential];
