// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { mssqlCredential } from "./credential";
import mssql from "./mssql";

export const nodes: NodeDefinition[] = [mssql];
export const credentialTypes: CredentialTypeDefinition[] = [mssqlCredential];
