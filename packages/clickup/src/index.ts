// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { clickupCredential } from "./credential";
import clickup from "./node";

export const nodes: NodeDefinition[] = [clickup];
export const credentialTypes: CredentialTypeDefinition[] = [clickupCredential];
