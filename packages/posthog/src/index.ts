// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { posthogCredential } from "./credential";
import posthog from "./node";

export const nodes: NodeDefinition[] = [posthog];
export const credentialTypes: CredentialTypeDefinition[] = [posthogCredential];
