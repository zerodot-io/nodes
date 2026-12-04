// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { zohoCrmCredential } from "./credential";
import zohoCrm from "./node";

export const nodes: NodeDefinition[] = [zohoCrm];
export const credentialTypes: CredentialTypeDefinition[] = [zohoCrmCredential];
