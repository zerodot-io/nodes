// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, mimeTypeOf, readBinary } from "@zerodot/node-sdk";
import {
  type CallOptions,
  callStrapi,
  callStrapiList,
  type FileUpload,
  STRAPI_API_TOKEN,
  STRAPI_PASSWORD,
  type StrapiAccess,
  strapiAccess,
} from "./api";
import { strapiConfig } from "./config";
import { downloadFile } from "./download";
import { STRAPI_ICON } from "./icon";
import { buildRequest, type StrapiRequest } from "./request";

/** Strapi 4 puts the fields of an entry in `attributes`. This moves them to the top. */
export function flattenAttributes(item: unknown): unknown {
  if (typeof item !== "object" || item === null || Array.isArray(item)) return item;
  const { attributes, ...rest } = item as Record<string, unknown>;
  if (typeof attributes !== "object" || attributes === null || Array.isArray(attributes)) {
    return item;
  }
  return { ...rest, ...attributes };
}

/**
 * The result of an answer. Strapi puts a content item in `data`, and the roles in `roles` or
 * `role`. A delete has no body, so an empty answer says that the call worked. A count is a number.
 */
export function unwrap(answer: unknown, pick: StrapiRequest["pick"]): unknown {
  if (typeof answer === "number") return { count: answer };
  if (typeof answer !== "object" || answer === null) return answer;
  if (!Array.isArray(answer) && Object.keys(answer).length === 0) return { success: true };
  if (pick && pick in answer) return (answer as Record<string, unknown>)[pick];
  return answer;
}

/** The file of an upload: from the binary data of the input, or from an address. */
export async function fileOf(
  file: NonNullable<StrapiRequest["file"]>,
  input: unknown,
  options: CallOptions,
): Promise<FileUpload> {
  if (file.source === "binary") {
    const binary = readBinary(input, file.property);
    return {
      bytes: new Uint8Array(Buffer.from(binary.data, "base64")),
      fileName: binary.fileName || "file",
      mimeType: binary.mimeType,
    };
  }
  const timeout = AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
  const { bytes, url, contentType } = await downloadFile(file.url, timeout);
  const name = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "") || "file";
  const mimeType = contentType?.split(";")[0]?.trim() || mimeTypeOf(name);
  return { bytes, fileName: name, mimeType };
}

const simplifyItems = (access: StrapiAccess, enabled: boolean, data: unknown): unknown => {
  if (access.version !== "v4" || !enabled) return data;
  return Array.isArray(data) ? data.map(flattenAttributes) : flattenAttributes(data);
};

export default defineNode({
  type: "strapi.api",
  label: "Strapi",
  description: "Manage entries, single types, media, users, and roles in Strapi",
  category: "integration",
  app: "Strapi",
  actions: [
    { label: "Create an entry", config: { resource: "entry", operation: "create" } },
    { label: "Get an entry", config: { resource: "entry", operation: "get" } },
    { label: "Get many entries", config: { resource: "entry", operation: "getAll" } },
    { label: "Update an entry", config: { resource: "entry", operation: "update" } },
    { label: "Delete an entry", config: { resource: "entry", operation: "delete" } },
    { label: "Get a single type", config: { resource: "singleType", operation: "get" } },
    { label: "Update a single type", config: { resource: "singleType", operation: "update" } },
    { label: "Delete a single type", config: { resource: "singleType", operation: "delete" } },
    { label: "Get many files", config: { resource: "media", operation: "getAll" } },
    { label: "Get a file", config: { resource: "media", operation: "get" } },
    { label: "Update a file", config: { resource: "media", operation: "update" } },
    { label: "Delete a file", config: { resource: "media", operation: "delete" } },
    { label: "Upload a file", config: { resource: "media", operation: "upload" } },
    { label: "Create a user", config: { resource: "user", operation: "create" } },
    { label: "Get a user", config: { resource: "user", operation: "get" } },
    { label: "Get many users", config: { resource: "user", operation: "getAll" } },
    { label: "Update a user", config: { resource: "user", operation: "update" } },
    { label: "Delete a user", config: { resource: "user", operation: "delete" } },
    { label: "Get the current user", config: { resource: "user", operation: "me" } },
    { label: "Count users", config: { resource: "user", operation: "count" } },
    { label: "Get many roles", config: { resource: "role", operation: "getAll" } },
    { label: "Get a role", config: { resource: "role", operation: "get" } },
    { label: "Log in", config: { resource: "auth", operation: "login" } },
    { label: "Register a user", config: { resource: "auth", operation: "register" } },
    {
      label: "Send a password reset email",
      config: { resource: "auth", operation: "forgotPassword" },
    },
    { label: "Reset a password", config: { resource: "auth", operation: "resetPassword" } },
    { label: "Change a password", config: { resource: "auth", operation: "changePassword" } },
    {
      label: "Send an email confirmation",
      config: { resource: "auth", operation: "sendEmailConfirmation" },
    },
  ],
  icon: "Database01Icon",
  iconUrl: STRAPI_ICON,
  config: strapiConfig,
  defaultConfig: {
    resource: "entry",
    operation: "getAll",
    contentType: "",
    dataJson: "{}",
    queryOptions: {},
    listOptions: {},
    simplify: true,
    fileSource: "binary",
    binaryPropertyName: "data",
    fileInfo: {},
    uploadLink: {},
    userFields: {},
    userOptions: {},
    registerExtraJson: "{}",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [STRAPI_API_TOKEN, STRAPI_PASSWORD],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "entry")}: ${config.operation}`
      : undefined,
  async run({ config, credential, input, signal }) {
    const access = strapiAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);
    const simplify = (data: unknown) =>
      simplifyItems(
        access,
        config.simplify && (config.resource === "entry" || config.resource === "singleType"),
        data,
      );

    if (request.list) {
      const items = await callStrapiList(
        access,
        request.call,
        request.list,
        config.returnAll ? null : config.limit,
        options,
      );
      return { port: "out", data: simplify(items) };
    }

    const call = request.file
      ? {
          ...request.call,
          form: {
            fields: request.call.form?.fields ?? {},
            file: await fileOf(request.file, input, options),
          },
        }
      : request.call;
    const answer = await callStrapi(access, call, options);
    return { port: "out", data: simplify(unwrap(answer, request.pick)) };
  },
});
