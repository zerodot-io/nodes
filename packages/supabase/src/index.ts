// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { supabaseCredential } from "./credential";
import supabase from "./node";

export const nodes: NodeDefinition[] = [supabase];
export const credentialTypes: CredentialTypeDefinition[] = [supabaseCredential];
