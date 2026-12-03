// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { spotifyCredential } from "./credential";
import spotify from "./node";

export const nodes: NodeDefinition[] = [spotify];
export const credentialTypes: CredentialTypeDefinition[] = [spotifyCredential];
