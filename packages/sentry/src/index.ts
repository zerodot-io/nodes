// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { sentryCredential } from "./credential";
import sentry from "./node";

export const nodes: NodeDefinition[] = [sentry];
export const credentialTypes: CredentialTypeDefinition[] = [sentryCredential];
