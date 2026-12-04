// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { paypalCredential } from "./credential";
import paypal from "./node";

export const nodes: NodeDefinition[] = [paypal];
export const credentialTypes: CredentialTypeDefinition[] = [paypalCredential];
