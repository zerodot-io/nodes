// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { woocommerceCredential } from "./credential";
import woocommerce from "./node";
import woocommerceTrigger from "./trigger";

export const nodes: NodeDefinition[] = [woocommerceTrigger, woocommerce];
export const credentialTypes: CredentialTypeDefinition[] = [woocommerceCredential];
