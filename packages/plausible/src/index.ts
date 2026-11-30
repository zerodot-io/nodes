// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { plausibleCredential } from "./credential";
import plausible from "./node";

export const nodes: NodeDefinition[] = [plausible];
export const credentialTypes: CredentialTypeDefinition[] = [plausibleCredential];
