// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { gupshupCredential } from "./credential";
import gupshup from "./node";

export const nodes: NodeDefinition[] = [gupshup];
export const credentialTypes: CredentialTypeDefinition[] = [gupshupCredential];
