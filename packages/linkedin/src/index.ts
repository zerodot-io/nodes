// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { linkedinCredential } from "./credential";
import linkedin from "./node";

export const nodes: NodeDefinition[] = [linkedin];
export const credentialTypes: CredentialTypeDefinition[] = [linkedinCredential];
