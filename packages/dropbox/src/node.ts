// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, readBinary, toBinary } from "@zerodot/node-sdk";
import { type CallOptions, contentDownload, contentUpload, dropboxToken, rpc } from "./api";
import { type DropboxConfig, dropboxConfig } from "./config";
import { DROPBOX_ICON } from "./icon";
import {
  copyBody,
  createFolderBody,
  deleteBody,
  downloadArg,
  getMetadataBody,
  listContinueBody,
  listFolderBody,
  listPage,
  MAX_RESULTS,
  metadataOf,
  moveBody,
  nameFromPath,
  normalizePath,
  PAGE_SIZE,
  requirePath,
  SEARCH_PAGE_SIZE,
  searchBody,
  searchContinueBody,
  searchPage,
  stringOf,
  uploadArg,
} from "./request";

type Rpc = (path: string, body: unknown, action: string) => Promise<unknown>;

const need = (value: string | undefined, name: string, operation: string): string => {
  const text = value?.trim();
  if (!text) throw new Error(`"${name}" is needed to ${operation}`);
  return text;
};

async function listAll(
  call: Rpc,
  firstPath: string,
  firstBody: unknown,
  continuePath: string,
  pageOf: (answer: unknown) => {
    entries: Record<string, unknown>[];
    cursor?: string;
    hasMore: boolean;
  },
  action: string,
  wanted: number,
) {
  const entries: Record<string, unknown>[] = [];
  let answer = await call(firstPath, firstBody, action);
  let page = pageOf(answer);
  entries.push(...page.entries);
  while (page.hasMore && page.cursor && entries.length < wanted) {
    answer = await call(continuePath, listContinueBody(page.cursor), action);
    page = pageOf(answer);
    entries.push(...page.entries);
  }
  return entries.slice(0, wanted);
}

async function runList(call: Rpc, config: DropboxConfig) {
  const wanted = config.returnAll ? MAX_RESULTS : config.limit;
  const path = normalizePath(config.path);
  return await listAll(
    call,
    "/files/list_folder",
    listFolderBody({ path, recursive: config.recursive }, Math.min(wanted, PAGE_SIZE)),
    "/files/list_folder/continue",
    listPage,
    "list the files",
    wanted,
  );
}

async function runSearch(call: Rpc, config: DropboxConfig) {
  const wanted = config.returnAll ? MAX_RESULTS : config.limit;
  const query = need(config.query, "query", "search");
  return await listAll(
    call,
    "/files/search_v2",
    searchBody(query, {
      path: config.path,
      limit: Math.min(wanted, SEARCH_PAGE_SIZE),
    }),
    "/files/search/continue_v2",
    searchPage,
    "search files",
    wanted,
  );
}

async function runDownload(call: Rpc, config: DropboxConfig, options: CallOptions, token: string) {
  const path = requirePath(config.path, "path", "download");
  const property = config.binaryPropertyName || "data";
  const { bytes, result } = await contentDownload(
    token,
    "/files/download",
    downloadArg(path),
    "download the file",
    options,
  );
  const meta = (result && typeof result === "object" ? result : {}) as Record<string, unknown>;
  const name = stringOf(meta.name) ?? nameFromPath(path) ?? "file";
  return { ...meta, binary: { [property]: toBinary(bytes, name) } };
}

async function runUpload(
  config: DropboxConfig,
  input: unknown,
  options: CallOptions,
  token: string,
) {
  const path = requirePath(config.path, "path", "upload");
  let bytes: Uint8Array;
  if (config.content !== undefined && config.content !== "") {
    bytes = Buffer.from(config.content, "utf8");
  } else {
    const binary = readBinary(input, config.binaryPropertyName || "data");
    bytes = new Uint8Array(Buffer.from(binary.data, "base64"));
  }
  return await contentUpload(
    token,
    "/files/upload",
    uploadArg(path, { mode: config.mode, autorename: config.autorename, mute: config.mute }),
    bytes,
    "upload the file",
    options,
  );
}

async function runFile(
  call: Rpc,
  config: DropboxConfig,
  input: unknown,
  options: CallOptions,
  token: string,
) {
  switch (config.operation) {
    case "list":
      return await runList(call, config);
    case "get": {
      const path = requirePath(config.path, "path", "get metadata");
      return await call("/files/get_metadata", getMetadataBody(path), "get the metadata");
    }
    case "download":
      return await runDownload(call, config, options, token);
    case "upload":
      return await runUpload(config, input, options, token);
    case "delete": {
      const path = requirePath(config.path, "path", "delete");
      return metadataOf(await call("/files/delete_v2", deleteBody(path), "delete the file"));
    }
    case "copy": {
      const fromPath = requirePath(config.fromPath, "fromPath", "copy");
      const toPath = requirePath(config.toPath, "toPath", "copy");
      return metadataOf(
        await call(
          "/files/copy_v2",
          copyBody(fromPath, toPath, config.autorename),
          "copy the file",
        ),
      );
    }
    case "move": {
      const fromPath = requirePath(config.fromPath, "fromPath", "move");
      const toPath = requirePath(config.toPath, "toPath", "move");
      return metadataOf(
        await call(
          "/files/move_v2",
          moveBody(fromPath, toPath, config.autorename),
          "move the file",
        ),
      );
    }
    case "search":
      return await runSearch(call, config);
  }
  throw new Error(`"${config.operation}" is not an operation of "file"`);
}

async function runFolder(call: Rpc, config: DropboxConfig) {
  switch (config.operation) {
    case "create": {
      const path = requirePath(config.path, "path", "create the folder");
      return metadataOf(
        await call(
          "/files/create_folder_v2",
          createFolderBody(path, config.autorename),
          "create the folder",
        ),
      );
    }
    case "list":
      return await runList(call, config);
    case "delete": {
      const path = requirePath(config.path, "path", "delete the folder");
      return metadataOf(await call("/files/delete_v2", deleteBody(path), "delete the folder"));
    }
  }
  throw new Error(`"${config.operation}" is not an operation of "folder"`);
}

export default defineNode({
  type: "dropbox.api",
  label: "Dropbox",
  description: "Manage files and folders in Dropbox",
  category: "integration",
  app: "Dropbox",
  actions: [
    { label: "List files", config: { resource: "file", operation: "list" } },
    { label: "Get file metadata", config: { resource: "file", operation: "get" } },
    { label: "Download a file", config: { resource: "file", operation: "download" } },
    { label: "Upload a file", config: { resource: "file", operation: "upload" } },
    { label: "Delete a file", config: { resource: "file", operation: "delete" } },
    { label: "Copy a file", config: { resource: "file", operation: "copy" } },
    { label: "Move a file", config: { resource: "file", operation: "move" } },
    { label: "Search files", config: { resource: "file", operation: "search" } },
    { label: "Create a folder", config: { resource: "folder", operation: "create" } },
    { label: "List a folder", config: { resource: "folder", operation: "list" } },
    { label: "Delete a folder", config: { resource: "folder", operation: "delete" } },
  ],
  icon: "CloudIcon",
  iconUrl: DROPBOX_ICON,
  config: dropboxConfig,
  defaultConfig: {
    resource: "file",
    operation: "list",
    path: "",
    recursive: false,
    returnAll: false,
    limit: 100,
    binaryPropertyName: "data",
    mode: "add",
    autorename: false,
    mute: false,
    timeoutMs: 30_000,
  },
  credentialTypes: ["dropbox.oauth2"],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "file")}: ${config.operation}`
      : undefined,
  async run({ config, input, credential, signal }) {
    const options: CallOptions = { signal, timeoutMs: config.timeoutMs };
    const token = dropboxToken(credential);
    const call: Rpc = (path, body, action) => rpc(token, path, body, action, options);

    const data =
      config.resource === "folder"
        ? await runFolder(call, config)
        : await runFile(call, config, input, options, token);
    return { port: "out", data };
  },
});
