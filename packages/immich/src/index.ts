// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { immichCredential } from "./credential";
import immich from "./node";

export const nodes: NodeDefinition[] = [immich];
export const credentialTypes: CredentialTypeDefinition[] = [immichCredential];
