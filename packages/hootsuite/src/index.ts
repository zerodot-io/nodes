// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { hootsuiteOAuth2Credential } from "./credential";
import hootsuite from "./node";

export const nodes: NodeDefinition[] = [hootsuite];
export const credentialTypes: CredentialTypeDefinition[] = [hootsuiteOAuth2Credential];
