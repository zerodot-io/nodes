// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { mqttCredential } from "./credential";
import mqttPublish from "./publish";
import mqttSubscribe from "./subscribe";

export const nodes: NodeDefinition[] = [mqttPublish, mqttSubscribe];
export const credentialTypes: CredentialTypeDefinition[] = [mqttCredential];
