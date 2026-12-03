// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { mediumCredential } from "./credential";
import medium from "./node";

export const nodes: NodeDefinition[] = [medium];
export const credentialTypes: CredentialTypeDefinition[] = [mediumCredential];
