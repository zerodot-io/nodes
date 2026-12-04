// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { grafanaCredential } from "./credential";
import grafana from "./node";

export const nodes: NodeDefinition[] = [grafana];
export const credentialTypes: CredentialTypeDefinition[] = [grafanaCredential];
