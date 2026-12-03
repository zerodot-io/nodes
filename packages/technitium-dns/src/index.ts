// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { technitiumDnsCredential } from "./credential";
import technitiumDns from "./node";

export const nodes: NodeDefinition[] = [technitiumDns];
export const credentialTypes: CredentialTypeDefinition[] = [technitiumDnsCredential];
