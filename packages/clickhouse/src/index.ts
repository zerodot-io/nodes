// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { clickhouseCredential } from "./credential";
import clickhouse from "./node";

export const nodes: NodeDefinition[] = [clickhouse];
export const credentialTypes: CredentialTypeDefinition[] = [clickhouseCredential];
