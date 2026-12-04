// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { brevoCredential } from "./credential";
import brevo from "./node";

export const nodes: NodeDefinition[] = [brevo];
export const credentialTypes: CredentialTypeDefinition[] = [brevoCredential];
