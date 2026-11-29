// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { mailgunCredential } from "./credential";
import mailgun from "./node";
import mailgunTrigger from "./trigger";

export const nodes: NodeDefinition[] = [mailgunTrigger, mailgun];
export const credentialTypes: CredentialTypeDefinition[] = [mailgunCredential];
