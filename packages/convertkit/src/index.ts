// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { convertkitCredential } from "./credential";
import convertkit from "./node";

export const nodes: NodeDefinition[] = [convertkit];
export const credentialTypes: CredentialTypeDefinition[] = [convertkitCredential];
