// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { elevenLabsCredential } from "./credential";
import elevenLabs from "./node";

export const nodes: NodeDefinition[] = [elevenLabs];
export const credentialTypes: CredentialTypeDefinition[] = [elevenLabsCredential];
