// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { zendeskCredential } from "./credential";
import zendesk from "./node";

export const nodes: NodeDefinition[] = [zendesk];
export const credentialTypes: CredentialTypeDefinition[] = [zendeskCredential];
