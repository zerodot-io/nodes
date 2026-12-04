// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { microsoftExcelOAuth2Credential } from "./credential";
import microsoftExcel from "./node";

export const nodes: NodeDefinition[] = [microsoftExcel];
export const credentialTypes: CredentialTypeDefinition[] = [microsoftExcelOAuth2Credential];
