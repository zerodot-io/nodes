// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import aiOptimization from "./ai-optimization";
import appData from "./app-data";
import backlinks from "./backlinks";
import businessData from "./business-data";
import contentAnalysis from "./content-analysis";
import contentGeneration from "./content-generation";
import { dataForSeoCredential } from "./credential";
import main from "./dataforseo";
import domainAnalytics from "./domain-analytics";
import keywords from "./keywords";
import labs from "./labs";
import merchant from "./merchant";
import onPage from "./on-page";
import serp from "./serp";

export const nodes: NodeDefinition[] = [
  main,
  aiOptimization,
  appData,
  backlinks,
  businessData,
  contentAnalysis,
  contentGeneration,
  domainAnalytics,
  keywords,
  labs,
  merchant,
  onPage,
  serp,
];
export const credentialTypes: CredentialTypeDefinition[] = [dataForSeoCredential];
