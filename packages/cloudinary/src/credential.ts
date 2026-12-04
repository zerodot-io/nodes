// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { CLOUDINARY_CREDENTIAL, callCloudinary, cloudinaryAccess } from "./api";
import { CLOUDINARY_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const cloudinaryCredential: CredentialTypeDefinition = {
  type: CLOUDINARY_CREDENTIAL,
  label: "Cloudinary API",
  fields: z.object({
    cloudName: z.string().min(1).meta({
      title: "Cloud Name",
      description: "Your Cloudinary cloud name",
      placeholder: "my-cloud",
    }),
    apiKey: z.string().min(1).meta({
      title: "API Key",
      description: "Your Cloudinary API key",
    }),
    apiSecret: z.string().min(1).meta({
      title: "API Secret",
      description: "Your Cloudinary API secret",
    }),
  }),
  secretFields: ["apiSecret"],
  icon: "CloudUploadIcon",
  iconUrl: CLOUDINARY_ICON,
  async test(credential) {
    const access = cloudinaryAccess(credential);
    await callCloudinary(
      access,
      {
        method: "GET",
        path: "/resources/image",
        query: { max_results: 1 },
        action: "check the credential",
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
