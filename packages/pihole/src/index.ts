// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { piholeCredential } from "./credential";
import pihole from "./node";

export const nodes: NodeDefinition[] = [pihole];
export const credentialTypes: CredentialTypeDefinition[] = [piholeCredential];
