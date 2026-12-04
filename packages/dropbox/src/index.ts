// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { dropboxOAuth2Credential } from "./credential";
import dropbox from "./node";

export const nodes: NodeDefinition[] = [dropbox];
export const credentialTypes: CredentialTypeDefinition[] = [dropboxOAuth2Credential];
