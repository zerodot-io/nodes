// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { stravaCredential } from "./credential";
import strava from "./node";

export const nodes: NodeDefinition[] = [strava];
export const credentialTypes: CredentialTypeDefinition[] = [stravaCredential];
