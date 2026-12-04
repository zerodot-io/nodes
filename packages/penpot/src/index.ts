// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { penpotCredential } from "./credential";
import penpot from "./node";

export const nodes: NodeDefinition[] = [penpot];
export const credentialTypes: CredentialTypeDefinition[] = [penpotCredential];
