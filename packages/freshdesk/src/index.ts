// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { freshdeskCredential } from "./credential";
import freshdesk from "./node";

export const nodes: NodeDefinition[] = [freshdesk];
export const credentialTypes: CredentialTypeDefinition[] = [freshdeskCredential];
