// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { duckdbCredential } from "./credential";
import duckdb from "./duckdb";

export const nodes: NodeDefinition[] = [duckdb];
export const credentialTypes: CredentialTypeDefinition[] = [duckdbCredential];
