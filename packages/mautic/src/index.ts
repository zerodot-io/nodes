// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { mauticCredential } from "./credential";
import mautic from "./node";

export const nodes: NodeDefinition[] = [mautic];
export const credentialTypes: CredentialTypeDefinition[] = [mauticCredential];
