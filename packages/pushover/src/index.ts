// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { pushoverCredential } from "./credential";
import pushover from "./node";

export const nodes: NodeDefinition[] = [pushover];
export const credentialTypes: CredentialTypeDefinition[] = [pushoverCredential];
