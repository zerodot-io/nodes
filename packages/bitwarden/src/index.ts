// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { bitwardenCredential } from "./credential";
import bitwarden from "./node";

export const nodes: NodeDefinition[] = [bitwarden];
export const credentialTypes: CredentialTypeDefinition[] = [bitwardenCredential];
