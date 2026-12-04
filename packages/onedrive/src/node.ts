// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, readBinary, toBinary } from "@zerodot/node-sdk";
import {
  type CallOptions,
  callGraph,
  callGraphMeta,
  downloadGraph,
  graphToken,
  ONEDRIVE_OAUTH2_CREDENTIAL,
  uploadGraph,
} from "./api";
import { type OnedriveConfig, onedriveConfig } from "./config";
import { ONEDRIVE_ICON } from "./icon";
import {
  copyRequest,
  createFolderRequest,
  deleteRequest,
  downloadRequest,
  getItemRequest,
  itemsOf,
  listChildrenRequest,
  moveRequest,
  searchRequest,
  uploadRequest,
} from "./request";

type Call = (request: Parameters<typeof callGraph>[1]) => Promise<unknown>;

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`"${name}" is needed to ${operation}`);
  return trimmed;
};

const PAGE_SIZE = 200;
const MAX_ITEMS = 10_000;

async function listItems(
  call: Call,
  config: OnedriveConfig,
  mode: "children" | "search",
): Promise<Record<string, unknown>[]> {
  const wanted = config.returnAll ? MAX_ITEMS : config.limit;
  const items: Record<string, unknown>[] = [];
  let next: string | undefined;
  let first = true;
  while (items.length < wanted) {
    const size = Math.min(wanted - items.length, PAGE_SIZE);
    const request =
      mode === "search"
        ? searchRequest(need(config.query, "query", "search"), size, first ? undefined : next)
        : listChildrenRequest(config.parentId, size, first ? undefined : next);
    const page = itemsOf(await call(request));
    items.push(...page.items);
    next = page.next;
    first = false;
    if (!next) break;
  }
  return items.slice(0, wanted);
}

async function download(
  call: Call,
  options: CallOptions,
  token: string,
  config: OnedriveConfig,
): Promise<unknown> {
  const item = (await call(getItemRequest(config.itemId, config.path))) as Record<string, unknown>;
  if (item.folder) throw new Error("A folder has no content to download");
  const name = typeof item.name === "string" && item.name ? item.name : "file";
  const file = (await downloadGraph(token, downloadRequest(config.itemId, config.path), options))
    .bytes;
  const mimeType = (item.file as Record<string, unknown> | undefined)?.mimeType as
    | string
    | undefined;
  const property = config.binaryPropertyName || "data";
  return {
    ...item,
    binary: {
      [property]: toBinary(file, name, typeof mimeType === "string" ? mimeType : undefined),
    },
  };
}

async function upload(
  call: (request: Parameters<typeof uploadGraph>[1]) => Promise<unknown>,
  config: OnedriveConfig,
  input: unknown,
): Promise<unknown> {
  const name = need(config.name, "name", "upload");
  let bytes: Uint8Array;
  const property = config.binaryPropertyName || "data";
  try {
    const binary = readBinary(input, property);
    bytes = new Uint8Array(Buffer.from(binary.data, "base64"));
  } catch (error) {
    const text = config.content;
    if (typeof text !== "string") throw error;
    bytes = new Uint8Array(Buffer.from(text, "utf8"));
  }
  return await call(uploadRequest(config.parentId, name, bytes));
}

async function runFile(
  call: Call,
  options: CallOptions,
  token: string,
  config: OnedriveConfig,
  input: unknown,
): Promise<unknown> {
  const { operation } = config;
  switch (operation) {
    case "list":
      return await listItems(call, config, "children");
    case "search":
      return await listItems(call, config, "search");
    case "get":
      return await call(getItemRequest(config.itemId, config.path));
    case "download":
      return await download(call, options, token, config);
    case "upload":
      return await upload((request) => uploadGraph(token, request, options), config, input);
    case "delete": {
      const id = need(config.itemId, "itemId", "delete");
      await call(deleteRequest(id));
      return { success: true, id, deleted: true };
    }
    case "copy": {
      const id = need(config.itemId, "itemId", "copy");
      const destination = need(config.destinationParentId, "destinationParentId", "copy");
      const result = await callGraphMeta(
        token,
        copyRequest(id, destination, config.name?.trim() || undefined),
        options,
      );
      return {
        success: true,
        id,
        status: result.status,
        monitorUrl: result.headers.get("location") ?? undefined,
        async: result.status === 202,
      };
    }
    case "move": {
      const id = need(config.itemId, "itemId", "move");
      const destination = need(config.destinationParentId, "destinationParentId", "move");
      return await call(moveRequest(id, destination, config.name?.trim() || undefined));
    }
  }
  throw new Error(`"${operation}" is not an operation of "file"`);
}

async function runFolder(call: Call, config: OnedriveConfig): Promise<unknown> {
  const { operation } = config;
  switch (operation) {
    case "create":
      return await call(
        createFolderRequest(
          config.parentId,
          need(config.name, "name", "create a folder"),
          config.conflictBehavior,
        ),
      );
    case "list":
      return await listItems(call, config, "children");
    case "delete": {
      const id = need(config.itemId, "itemId", "delete a folder");
      await call(deleteRequest(id));
      return { success: true, id, deleted: true };
    }
  }
  throw new Error(`"${operation}" is not an operation of "folder"`);
}

export default defineNode({
  type: "onedrive.api",
  label: "OneDrive",
  description: "Manage files and folders in OneDrive",
  category: "integration",
  app: "OneDrive",
  actions: [
    { label: "List files", config: { resource: "file", operation: "list" } },
    { label: "Get a file", config: { resource: "file", operation: "get" } },
    { label: "Download a file", config: { resource: "file", operation: "download" } },
    { label: "Upload a file", config: { resource: "file", operation: "upload" } },
    { label: "Delete a file", config: { resource: "file", operation: "delete" } },
    { label: "Copy a file", config: { resource: "file", operation: "copy" } },
    { label: "Move a file", config: { resource: "file", operation: "move" } },
    { label: "Search files", config: { resource: "file", operation: "search" } },
    { label: "Create a folder", config: { resource: "folder", operation: "create" } },
    { label: "List folders", config: { resource: "folder", operation: "list" } },
    { label: "Delete a folder", config: { resource: "folder", operation: "delete" } },
  ],
  icon: "CloudIcon",
  iconUrl: ONEDRIVE_ICON,
  config: onedriveConfig,
  defaultConfig: {
    resource: "file",
    operation: "list",
    parentId: "root",
    binaryPropertyName: "data",
    conflictBehavior: "rename",
    returnAll: false,
    limit: 50,
    timeoutMs: 30_000,
  },
  credentialTypes: [ONEDRIVE_OAUTH2_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "file")}: ${config.operation}`
      : undefined,
  async run({ config, input, credential, signal }) {
    const options: CallOptions = { signal, timeoutMs: config.timeoutMs };
    const token = await graphToken(credential, options);
    const call: Call = (request) => callGraph(token, request, options);

    if (config.resource === "folder") {
      return { port: "out", data: await runFolder(call, config) };
    }
    return { port: "out", data: await runFile(call, options, token, config, input) };
  },
});
