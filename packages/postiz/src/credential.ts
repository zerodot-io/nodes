// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { isRecord } from "@zerodot/node-sdk";
import { z } from "zod";
import { callPostiz, POSTIZ_API, POSTIZ_CREDENTIAL, postizAccess } from "./api";
import { POSTIZ_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const postizCredential: CredentialTypeDefinition = {
  type: POSTIZ_CREDENTIAL,
  label: "Postiz API",
  fields: z.object({
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description:
        "Get it in Postiz under Settings. An OAuth app token (starts with pos_) also works",
    }),
    baseUrl: z.string().optional().meta({
      title: "Base URL",
      placeholder: POSTIZ_API,
      description:
        "Empty means Postiz Cloud. For a self-hosted server, use https://your-domain/api",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: POSTIZ_ICON,
  async test(credential) {
    const answer = await callPostiz(
      postizAccess(credential),
      { method: "GET", path: "/is-connected" },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
    if (isRecord(answer) && answer.connected === false) {
      throw new Error("Postiz says that the API key is not connected");
    }
  },
};
