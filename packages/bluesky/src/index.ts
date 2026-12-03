// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { blueskyCredential } from "./credential";
import bluesky from "./node";

export const nodes: NodeDefinition[] = [bluesky];
export const credentialTypes: CredentialTypeDefinition[] = [blueskyCredential];
