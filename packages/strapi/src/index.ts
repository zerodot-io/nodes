// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { strapiApiTokenCredential, strapiPasswordCredential } from "./credential";
import strapi from "./node";
import strapiTrigger from "./trigger";

export const nodes: NodeDefinition[] = [strapiTrigger, strapi];
export const credentialTypes: CredentialTypeDefinition[] = [
  strapiApiTokenCredential,
  strapiPasswordCredential,
];
