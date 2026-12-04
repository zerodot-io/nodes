// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { sendgridCredential } from "./credential";
import sendgrid from "./node";

export const nodes: NodeDefinition[] = [sendgrid];
export const credentialTypes: CredentialTypeDefinition[] = [sendgridCredential];
