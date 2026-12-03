// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { mastodonCredential } from "./credential";
import mastodon from "./node";

export const nodes: NodeDefinition[] = [mastodon];
export const credentialTypes: CredentialTypeDefinition[] = [mastodonCredential];
