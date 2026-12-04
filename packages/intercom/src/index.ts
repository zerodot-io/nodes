// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { intercomCredential } from "./credential";
import intercom from "./node";

export const nodes: NodeDefinition[] = [intercom];
export const credentialTypes: CredentialTypeDefinition[] = [intercomCredential];
