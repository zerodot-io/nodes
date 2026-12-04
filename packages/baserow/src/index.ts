// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { baserowCredential } from "./credential";
import baserow from "./node";

export const nodes: NodeDefinition[] = [baserow];
export const credentialTypes: CredentialTypeDefinition[] = [baserowCredential];
