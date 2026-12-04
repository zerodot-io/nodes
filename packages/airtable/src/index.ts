// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { airtableCredential } from "./credential";
import airtable from "./node";

export const nodes: NodeDefinition[] = [airtable];
export const credentialTypes: CredentialTypeDefinition[] = [airtableCredential];
