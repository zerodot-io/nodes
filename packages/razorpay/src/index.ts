// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { razorpayCredential } from "./credential";
import razorpay from "./node";

export const nodes: NodeDefinition[] = [razorpay];
export const credentialTypes: CredentialTypeDefinition[] = [razorpayCredential];
