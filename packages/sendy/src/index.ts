// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { sendyCredential } from "./credential";
import sendy from "./node";

export const nodes: NodeDefinition[] = [sendy];
export const credentialTypes: CredentialTypeDefinition[] = [sendyCredential];
