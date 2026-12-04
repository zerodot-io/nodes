// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { klaviyoCredential } from "./credential";
import klaviyo from "./node";

export const nodes: NodeDefinition[] = [klaviyo];
export const credentialTypes: CredentialTypeDefinition[] = [klaviyoCredential];
