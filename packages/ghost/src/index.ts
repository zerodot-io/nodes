// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { ghostAdminCredential, ghostContentCredential } from "./credential";
import ghost from "./node";
import ghostTrigger from "./trigger";

export const nodes: NodeDefinition[] = [ghostTrigger, ghost];
export const credentialTypes: CredentialTypeDefinition[] = [
  ghostAdminCredential,
  ghostContentCredential,
];
