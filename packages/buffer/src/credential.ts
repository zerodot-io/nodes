// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, ResolvedCredential } from "@zerodot/node-sdk";
import { z } from "zod";
import { BUFFER_CREDENTIAL, bufferAccess } from "./api";
import { BUFFER_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

/** Checks the key with a cheap read of the account. */
async function check({ type, data }: ResolvedCredential): Promise<void> {
  const access = bufferAccess({ type, data });
  const response = await fetch(access.baseUrl, {
    method: "POST",
    headers: {
      authorization: `Bearer ${access.token}`,
      accept: "application/json",
      "content-type": "application/json",
      "user-agent": "zerodot",
    },
    body: JSON.stringify({ query: "query { account { id } }" }),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 401) throw new Error("Buffer did not accept the API key");
  if (!response.ok) throw new Error(`Buffer answered with status ${response.status}`);
  const answer = (await response.json().catch(() => null)) as {
    errors?: { message?: string }[];
  } | null;
  if (answer?.errors?.length) {
    throw new Error(`Buffer refused the API key: ${answer.errors[0]?.message ?? "no message"}`);
  }
}

export const bufferCredential: CredentialTypeDefinition = {
  type: BUFFER_CREDENTIAL,
  label: "Buffer API key",
  fields: z.object({
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "Make a key in Buffer: Settings > API. An OAuth access token also works",
    }),
    /** The API address, for a test server. Empty means the Buffer cloud. */
    server: z.url().optional().meta({ placeholder: "https://api.buffer.com" }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: BUFFER_ICON,
  test: check,
};
