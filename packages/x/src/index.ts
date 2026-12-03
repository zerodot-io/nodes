// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { xCredential } from "./credential";
import x from "./node";

export const nodes: NodeDefinition[] = [x];
export const credentialTypes: CredentialTypeDefinition[] = [xCredential];
