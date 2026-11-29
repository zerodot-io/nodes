// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { contentfulDeliveryCredential, contentfulManagementCredential } from "./credential";
import contentful from "./node";
import contentfulTrigger from "./trigger";

export const nodes: NodeDefinition[] = [contentfulTrigger, contentful];
export const credentialTypes: CredentialTypeDefinition[] = [
  contentfulDeliveryCredential,
  contentfulManagementCredential,
];
