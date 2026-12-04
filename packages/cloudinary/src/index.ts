// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { cloudinaryCredential } from "./credential";
import cloudinary from "./node";

export const nodes: NodeDefinition[] = [cloudinary];
export const credentialTypes: CredentialTypeDefinition[] = [cloudinaryCredential];
