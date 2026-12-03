// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { discourseCredential } from "./credential";
import discourse from "./node";

export const nodes: NodeDefinition[] = [discourse];
export const credentialTypes: CredentialTypeDefinition[] = [discourseCredential];
