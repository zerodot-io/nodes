// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { mailchimpCredential } from "./credential";
import mailchimp from "./node";
import mailchimpTrigger from "./trigger";

export const nodes: NodeDefinition[] = [mailchimpTrigger, mailchimp];
export const credentialTypes: CredentialTypeDefinition[] = [mailchimpCredential];
