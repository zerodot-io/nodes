// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { syncthingCredential } from "./credential";
import syncthing from "./node";

export const nodes: NodeDefinition[] = [syncthing];
export const credentialTypes: CredentialTypeDefinition[] = [syncthingCredential];
