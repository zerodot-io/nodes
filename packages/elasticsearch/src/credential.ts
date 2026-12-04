// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { callElasticsearch, ELASTICSEARCH_CREDENTIAL, elasticsearchAccess } from "./api";
import { ELASTICSEARCH_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const elasticsearchCredential: CredentialTypeDefinition = {
  type: ELASTICSEARCH_CREDENTIAL,
  label: "Elasticsearch",
  fields: z
    .object({
      /** Base URL of the Elasticsearch cluster, for example https://localhost:9200. */
      baseUrl: z.string().min(1).meta({
        title: "Base URL",
        description: "Base URL of the Elasticsearch cluster, for example https://localhost:9200",
        placeholder: "https://localhost:9200",
      }),
      /** How to authenticate with Elasticsearch. */
      authType: z
        .enum(["apiKey", "basic"])
        .default("apiKey")
        .meta({
          title: "Authentication Type",
          labels: {
            apiKey: "API Key",
            basic: "Basic Auth",
          },
          hints: {
            apiKey: "Use an Elasticsearch API key",
            basic: "Use a username and password",
          },
        }),
      /** Elasticsearch API key. */
      apiKey: z
        .string()
        .optional()
        .meta({
          showWhen: { authType: ["apiKey"] },
          title: "API Key",
          description: "Elasticsearch API key",
          requiredWhenShown: true,
        }),
      /** Username for basic authentication. */
      username: z
        .string()
        .optional()
        .meta({
          showWhen: { authType: ["basic"] },
          title: "Username",
          description: "Username for basic authentication",
          requiredWhenShown: true,
        }),
      /** Password for basic authentication. */
      password: z
        .string()
        .optional()
        .meta({
          showWhen: { authType: ["basic"] },
          title: "Password",
          description: "Password for basic authentication",
          requiredWhenShown: true,
        }),
    })
    .superRefine((value, context) => {
      if (value.authType === "apiKey" && !value.apiKey?.trim()) {
        context.addIssue({
          code: "custom",
          path: ["apiKey"],
          message: 'API key authentication needs "apiKey"',
        });
      }
      if (value.authType === "basic") {
        if (!value.username?.trim()) {
          context.addIssue({
            code: "custom",
            path: ["username"],
            message: 'Basic authentication needs "username"',
          });
        }
        if (value.password === undefined || value.password === "") {
          context.addIssue({
            code: "custom",
            path: ["password"],
            message: 'Basic authentication needs "password"',
          });
        }
      }
    }),
  secretFields: ["apiKey", "password"],
  icon: "Key01Icon",
  iconUrl: ELASTICSEARCH_ICON,
  async test(credential) {
    const access = elasticsearchAccess(credential);
    await callElasticsearch(
      access,
      { method: "GET", path: "/" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
