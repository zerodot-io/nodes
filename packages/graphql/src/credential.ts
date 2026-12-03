// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { GRAPHQL_CREDENTIAL, callGraphql, graphqlAccess } from "./api";
import { GRAPHQL_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const graphqlCredential: CredentialTypeDefinition = {
  type: GRAPHQL_CREDENTIAL,
  label: "GraphQL Endpoint",
  fields: z.object({
    /** The GraphQL HTTP endpoint URL. */
    endpoint: z.string().url().meta({
      title: "Endpoint URL",
      description: "The GraphQL HTTP endpoint URL",
    }),
    /** Optional bearer token sent as an Authorization header. */
    bearerToken: z.string().optional().meta({
      title: "Bearer Token",
      description: "Optional bearer token sent as an Authorization header",
    }),
    /** Optional JSON object with custom headers. */
    headers: z
      .string()
      .optional()
      .meta({
        ui: "textarea",
        title: "Headers",
        description: 'Optional JSON object with custom headers, for example {"X-Api-Key":"..."}',
      }),
  }),
  secretFields: ["bearerToken", "headers"],
  icon: "CodeIcon",
  iconUrl: GRAPHQL_ICON,
  async test(credential) {
    const access = graphqlAccess(credential);
    await callGraphql(
      access,
      { query: "{ __typename }" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
