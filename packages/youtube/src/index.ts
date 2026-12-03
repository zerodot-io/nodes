// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { youtubeCredential } from "./credential";
import youtube from "./node";

export const nodes: NodeDefinition[] = [youtube];
export const credentialTypes: CredentialTypeDefinition[] = [youtubeCredential];
