// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { whatsappCredential, whatsappTriggerCredential } from "./credential";
import whatsapp from "./node";
import whatsappTrigger from "./trigger";

export const nodes: NodeDefinition[] = [whatsappTrigger, whatsapp];
export const credentialTypes: CredentialTypeDefinition[] = [
  whatsappCredential,
  whatsappTriggerCredential,
];
