// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { karakeepCredential } from "./credential";
import karakeep from "./node";

export const nodes: NodeDefinition[] = [karakeep];
export const credentialTypes: CredentialTypeDefinition[] = [karakeepCredential];
