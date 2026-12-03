// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  CLICKHOUSE_CREDENTIAL,
  DEFAULT_BASE_URL,
  callClickHouse,
  clickhouseAccess,
} from "./api";
import { CLICKHOUSE_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const clickhouseCredential: CredentialTypeDefinition = {
  type: CLICKHOUSE_CREDENTIAL,
  label: "ClickHouse HTTP",
  fields: z.object({
    /** Base URL of the ClickHouse HTTP interface, for example https://play.clickhouse.com. */
    baseUrl: z.string().min(1).default(DEFAULT_BASE_URL).meta({
      title: "Base URL",
      description: "Base URL of the ClickHouse HTTP interface",
      placeholder: DEFAULT_BASE_URL,
    }),
    /** ClickHouse username. */
    username: z.string().min(1).default("default").meta({
      title: "Username",
      description: "ClickHouse username",
      placeholder: "default",
    }),
    /** ClickHouse password. Leave empty for users without a password. */
    password: z.string().default("").meta({
      title: "Password",
      description: "ClickHouse password. Leave empty for users without a password",
    }),
  }),
  secretFields: ["password"],
  icon: "Key01Icon",
  iconUrl: CLICKHOUSE_ICON,
  async test(credential) {
    const access = clickhouseAccess(credential);
    await callClickHouse(
      access,
      { query: "SELECT 1" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
