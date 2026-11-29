// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { beehiivCredential } from "./credential";
import beehiiv from "./node";
import beehiivTrigger from "./trigger";

export const nodes: NodeDefinition[] = [beehiivTrigger, beehiiv];
export const credentialTypes: CredentialTypeDefinition[] = [beehiivCredential];
