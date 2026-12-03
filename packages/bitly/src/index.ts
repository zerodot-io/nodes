// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { bitlyCredential } from "./credential";
import bitly from "./node";

export const nodes: NodeDefinition[] = [bitly];
export const credentialTypes: CredentialTypeDefinition[] = [bitlyCredential];
