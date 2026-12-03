// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { graphqlCredential } from "./credential";
import graphql from "./node";

export const nodes: NodeDefinition[] = [graphql];
export const credentialTypes: CredentialTypeDefinition[] = [graphqlCredential];
