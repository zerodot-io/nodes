// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { tailscaleCredential } from "./credential";
import tailscale from "./node";

export const nodes: NodeDefinition[] = [tailscale];
export const credentialTypes: CredentialTypeDefinition[] = [tailscaleCredential];
