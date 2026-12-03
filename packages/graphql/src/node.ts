// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callGraphql, GRAPHQL_CREDENTIAL, graphqlAccess, parseVariables } from "./api";
import { graphqlConfig } from "./config";
import { GRAPHQL_ICON } from "./icon";

export default defineNode({
  type: "graphql.api",
  label: "GraphQL",
  description: "Execute GraphQL queries and mutations against an HTTP endpoint",
  category: "integration",
  app: "GraphQL",
  actions: [{ label: "Execute query", config: { operation: "execute" } }],
  icon: "Code01Icon",
  iconUrl: GRAPHQL_ICON,
  config: graphqlConfig,
  defaultConfig: {
    operation: "execute",
    query: "query { __typename }",
    timeoutMs: 30_000,
  },
  credentialTypes: [GRAPHQL_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operationName === "string" && config.operationName.trim() !== ""
      ? config.operationName.trim()
      : "execute",
  async run({ config, credential, signal }) {
    const access = graphqlAccess(credential);
    const variables = parseVariables(config.variables);
    const data = await callGraphql(
      access,
      {
        query: config.query,
        variables,
        operationName: config.operationName,
      },
      { signal, timeoutMs: config.timeoutMs },
    );
    return { port: "out", data };
  },
});
