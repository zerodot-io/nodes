// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, readBinary, toBinary } from "@zerodot/node-sdk";
import {
  type CallOptions,
  callOcs,
  davFileUrl,
  MAX_ITEMS,
  NEXTCLOUD_API_CREDENTIAL,
  NEXTCLOUD_OAUTH2_CREDENTIAL,
  type NextcloudAccess,
  nextcloudAccess,
  normalizeDavPath,
  resolveUserId,
  sendDav,
} from "./api";
import { type NextcloudConfig, nextcloudConfig } from "./config";
import { NEXTCLOUD_ICON } from "./icon";
import { getGroups, getShares, getTrashItems, getUsers } from "./loaders";
import {
  buildGroupRequest,
  buildUserRequest,
  copyOrMove,
  deleteTrashItem,
  emptyTrashbin,
  ensureParentFolders,
  listTrashbin,
  need,
  propfindFiles,
  restoreTrashItem,
  runShare,
  searchFiles,
  setFavorite,
} from "./request";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function resolveUploadPath(rawPath: string | undefined, fileName: string | undefined): string {
  const trimmed = (rawPath ?? "").trim();
  const fallback = fileName?.trim() || "file";
  if (!trimmed || trimmed === "/") return normalizeDavPath(fallback);
  if (trimmed.endsWith("/")) return normalizeDavPath(`${trimmed}${fallback}`);
  return normalizeDavPath(trimmed);
}

async function runFile(
  access: NextcloudAccess,
  userId: string,
  cfg: NextcloudConfig,
  input: unknown,
  options: CallOptions,
): Promise<unknown> {
  const { operation } = cfg;
  const limit = cfg.returnAll ? MAX_ITEMS : cfg.limit;

  switch (operation) {
    case "list": {
      const depth = cfg.recursive ? "infinity" : "1";
      const items = await propfindFiles(access, userId, cfg.path, depth, options);
      const filtered =
        cfg.itemType === "files"
          ? items.filter((item) => item.type === "file")
          : cfg.itemType === "folders"
            ? items.filter((item) => item.type === "folder")
            : items;
      return filtered.slice(0, limit);
    }
    case "search":
      return await searchFiles(access, userId, cfg, options);
    case "get": {
      const path = need(cfg.path, "path", "get a file");
      const items = await propfindFiles(access, userId, path, "0", options);
      if (!items[0]) throw new Error(`Nextcloud did not return metadata for "${path}"`);
      return items[0];
    }
    case "download": {
      const path = need(cfg.path, "path", "download a file");
      const items = await propfindFiles(access, userId, path, "0", options);
      const meta = items[0];
      if (!meta) throw new Error(`Nextcloud did not find "${path}"`);
      if (meta.type === "folder") {
        throw new Error("A folder has no content to download");
      }
      const normalized = normalizeDavPath(path);
      const response = await sendDav(
        access,
        {
          method: "GET",
          url: davFileUrl(access.baseUrl, userId, normalized),
          action: "download the file",
        },
        options,
      );
      const bytes = new Uint8Array(await response.arrayBuffer());
      const property = cfg.binaryPropertyName.trim() || "data";
      const mimeType =
        response.headers.get("content-type")?.split(";")[0]?.trim() || meta.contentType;
      return {
        ...meta,
        binary: {
          [property]: toBinary(bytes, meta.name, mimeType),
        },
      };
    }
    case "upload": {
      const binary = readBinary(input, cfg.binaryPropertyName.trim() || "data");
      const normalized = resolveUploadPath(cfg.path, binary.fileName);
      if (!normalized) throw new Error('"path" is needed to upload a file');
      if (cfg.createParents) await ensureParentFolders(access, userId, normalized, options);
      const bytes = new Uint8Array(Buffer.from(binary.data, "base64"));
      const contentType = cfg.contentType?.trim() || binary.mimeType || "application/octet-stream";
      const response = await sendDav(
        access,
        {
          method: "PUT",
          url: davFileUrl(access.baseUrl, userId, normalized),
          headers: { "Content-Type": contentType },
          body: bytes,
          action: "upload the file",
        },
        options,
      );
      const etag = response.headers.get("etag")?.replace(/^"|"$/g, "");
      const fileId = response.headers.get("oc-fileid") ?? undefined;
      return {
        success: true,
        path: `/${normalized}`,
        size: bytes.byteLength,
        contentType,
        ...(etag && { etag }),
        ...(fileId && { id: fileId }),
      };
    }
    case "createFromText": {
      const normalized = normalizeDavPath(need(cfg.path, "path", "create a file from text"));
      if (!normalized) throw new Error('"path" cannot be empty');
      if (cfg.createParents) await ensureParentFolders(access, userId, normalized, options);
      const content = cfg.content ?? "";
      const bytes = new Uint8Array(Buffer.from(content, "utf8"));
      const contentType = cfg.contentType?.trim() || "text/plain; charset=utf-8";
      const response = await sendDav(
        access,
        {
          method: "PUT",
          url: davFileUrl(access.baseUrl, userId, normalized),
          headers: { "Content-Type": contentType },
          body: bytes,
          action: "create the file",
        },
        options,
      );
      const etag = response.headers.get("etag")?.replace(/^"|"$/g, "");
      const fileId = response.headers.get("oc-fileid") ?? undefined;
      return {
        success: true,
        path: `/${normalized}`,
        size: bytes.byteLength,
        contentType,
        ...(etag && { etag }),
        ...(fileId && { id: fileId }),
      };
    }
    case "copy":
      return await copyOrMove(
        access,
        userId,
        "COPY",
        need(cfg.path, "path", "copy a file"),
        need(cfg.destinationPath, "destinationPath", "copy a file"),
        cfg.overwrite,
        options,
      );
    case "move":
      return await copyOrMove(
        access,
        userId,
        "MOVE",
        need(cfg.path, "path", "move a file"),
        need(cfg.destinationPath, "destinationPath", "move a file"),
        cfg.overwrite,
        options,
      );
    case "delete": {
      const normalized = normalizeDavPath(need(cfg.path, "path", "delete a file"));
      if (!normalized) throw new Error('"path" cannot be the root folder');
      await sendDav(
        access,
        {
          method: "DELETE",
          url: davFileUrl(access.baseUrl, userId, normalized),
          action: "delete the file",
        },
        options,
      );
      return { success: true, path: `/${normalized}`, deleted: true };
    }
    case "setFavorite":
      return await setFavorite(
        access,
        userId,
        need(cfg.path, "path", "update favorite state"),
        cfg.favorite,
        options,
      );
  }
  throw new Error(`"${operation}" is not an operation of "file"`);
}

async function runFolder(
  access: NextcloudAccess,
  userId: string,
  cfg: NextcloudConfig,
  options: CallOptions,
): Promise<unknown> {
  const { operation } = cfg;
  switch (operation) {
    case "create": {
      const normalized = normalizeDavPath(need(cfg.path, "path", "create a folder"));
      if (!normalized) throw new Error('"path" cannot be empty');
      if (cfg.createParents) await ensureParentFolders(access, userId, normalized, options);
      await sendDav(
        access,
        {
          method: "MKCOL",
          url: `${davFileUrl(access.baseUrl, userId, normalized)}/`,
          action: "create the folder",
        },
        options,
      );
      return { success: true, path: `/${normalized}` };
    }
    case "list": {
      const depth = cfg.recursive ? "infinity" : "1";
      const items = await propfindFiles(access, userId, cfg.path, depth, options);
      const limit = cfg.returnAll ? MAX_ITEMS : cfg.limit;
      return items.slice(0, limit);
    }
    case "get": {
      const path = need(cfg.path, "path", "get a folder");
      const items = await propfindFiles(access, userId, path, "0", options);
      if (!items[0]) throw new Error(`Nextcloud did not return metadata for "${path}"`);
      return items[0];
    }
    case "copy":
      return await copyOrMove(
        access,
        userId,
        "COPY",
        need(cfg.path, "path", "copy a folder"),
        need(cfg.destinationPath, "destinationPath", "copy a folder"),
        cfg.overwrite,
        options,
      );
    case "move":
      return await copyOrMove(
        access,
        userId,
        "MOVE",
        need(cfg.path, "path", "move a folder"),
        need(cfg.destinationPath, "destinationPath", "move a folder"),
        cfg.overwrite,
        options,
      );
    case "delete": {
      const normalized = normalizeDavPath(need(cfg.path, "path", "delete a folder"));
      if (!normalized) throw new Error('"path" cannot be the root folder');
      await sendDav(
        access,
        {
          method: "DELETE",
          url: `${davFileUrl(access.baseUrl, userId, normalized)}/`,
          action: "delete the folder",
        },
        options,
      );
      return { success: true, path: `/${normalized}`, deleted: true };
    }
  }
  throw new Error(`"${operation}" is not an operation of "folder"`);
}

async function runTrashbin(
  access: NextcloudAccess,
  userId: string,
  cfg: NextcloudConfig,
  options: CallOptions,
): Promise<unknown> {
  const { operation } = cfg;
  switch (operation) {
    case "list":
      return await listTrashbin(access, userId, cfg.returnAll ? MAX_ITEMS : cfg.limit, options);
    case "restore":
      return await restoreTrashItem(
        access,
        userId,
        need(cfg.trashItem, "trashItem", "restore a trashbin item"),
        options,
      );
    case "delete":
      return await deleteTrashItem(
        access,
        userId,
        need(cfg.trashItem, "trashItem", "delete a trashbin item"),
        options,
      );
    case "empty":
      return await emptyTrashbin(access, userId, options);
  }
  throw new Error(`"${operation}" is not an operation of "trashbin"`);
}

function unwrapIdList(data: unknown, field: "users" | "groups"): unknown {
  if (isRecord(data) && Array.isArray(data[field])) {
    return (data[field] as unknown[]).map((id) => ({ id }));
  }
  return data;
}

export default defineNode({
  type: "nextcloud.api",
  label: "Nextcloud",
  description:
    "Manage files, folders, shares, trashbin items, users, and groups in Nextcloud (self-hosted or managed)",
  category: "integration",
  app: "Nextcloud",
  actions: [
    { label: "List files", config: { resource: "file", operation: "list" } },
    { label: "Search files", config: { resource: "file", operation: "search" } },
    { label: "Get a file", config: { resource: "file", operation: "get" } },
    { label: "Download a file", config: { resource: "file", operation: "download" } },
    { label: "Upload a file", config: { resource: "file", operation: "upload" } },
    { label: "Create a file from text", config: { resource: "file", operation: "createFromText" } },
    { label: "Copy a file", config: { resource: "file", operation: "copy" } },
    { label: "Move a file", config: { resource: "file", operation: "move" } },
    { label: "Delete a file", config: { resource: "file", operation: "delete" } },
    { label: "Set file favorite", config: { resource: "file", operation: "setFavorite" } },
    { label: "Create a folder", config: { resource: "folder", operation: "create" } },
    { label: "List a folder", config: { resource: "folder", operation: "list" } },
    { label: "Get a folder", config: { resource: "folder", operation: "get" } },
    { label: "Copy a folder", config: { resource: "folder", operation: "copy" } },
    { label: "Move a folder", config: { resource: "folder", operation: "move" } },
    { label: "Delete a folder", config: { resource: "folder", operation: "delete" } },
    { label: "Create a share", config: { resource: "share", operation: "create" } },
    { label: "Get a share", config: { resource: "share", operation: "get" } },
    { label: "Get many shares", config: { resource: "share", operation: "getAll" } },
    { label: "Update a share", config: { resource: "share", operation: "update" } },
    { label: "Delete a share", config: { resource: "share", operation: "delete" } },
    { label: "List trashbin items", config: { resource: "trashbin", operation: "list" } },
    { label: "Restore from trashbin", config: { resource: "trashbin", operation: "restore" } },
    { label: "Delete from trashbin", config: { resource: "trashbin", operation: "delete" } },
    { label: "Empty trashbin", config: { resource: "trashbin", operation: "empty" } },
    { label: "Get current user", config: { resource: "user", operation: "getCurrent" } },
    { label: "Get many users", config: { resource: "user", operation: "getAll" } },
    { label: "Get a user", config: { resource: "user", operation: "get" } },
    { label: "Create a user", config: { resource: "user", operation: "create" } },
    { label: "Update a user", config: { resource: "user", operation: "update" } },
    { label: "Enable a user", config: { resource: "user", operation: "enable" } },
    { label: "Disable a user", config: { resource: "user", operation: "disable" } },
    { label: "Delete a user", config: { resource: "user", operation: "delete" } },
    { label: "Get user groups", config: { resource: "user", operation: "getGroups" } },
    { label: "Add user to group", config: { resource: "user", operation: "addToGroup" } },
    { label: "Remove user from group", config: { resource: "user", operation: "removeFromGroup" } },
    { label: "Get many groups", config: { resource: "group", operation: "getAll" } },
    { label: "Get group members", config: { resource: "group", operation: "getMembers" } },
    { label: "Create a group", config: { resource: "group", operation: "create" } },
    { label: "Delete a group", config: { resource: "group", operation: "delete" } },
  ],
  icon: "CloudServerIcon",
  iconUrl: NEXTCLOUD_ICON,
  config: nextcloudConfig,
  defaultConfig: {
    authentication: "api",
    resource: "file",
    operation: "list",
    path: "",
    overwrite: false,
    createParents: true,
    binaryPropertyName: "data",
    favorite: true,
    recursive: false,
    itemType: "all",
    returnAll: false,
    limit: 100,
    offset: 0,
    shareType: "3",
    reshares: false,
    subfiles: false,
    updateKey: "displayname",
    timeoutMs: 30_000,
  },
  credentialTypes: [NEXTCLOUD_API_CREDENTIAL, NEXTCLOUD_OAUTH2_CREDENTIAL],
  credentialRules: {
    [NEXTCLOUD_API_CREDENTIAL]: { showWhen: { authentication: ["api"] } },
    [NEXTCLOUD_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["oAuth2"] } },
  },
  loadOptions: { getUsers, getGroups, getShares, getTrashItems },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "file")}: ${config.operation}`
      : undefined,
  async run({ config, input, credential, signal }) {
    const access = nextcloudAccess(credential);
    const options: CallOptions = { signal, timeoutMs: config.timeoutMs };

    if (config.resource === "share") {
      return { port: "out", data: await runShare(access, config, options) };
    }
    if (config.resource === "user") {
      const data = await callOcs(access, buildUserRequest(config), options);
      const out = config.operation === "getAll" ? unwrapIdList(data, "users") : data;
      return { port: "out", data: out };
    }
    if (config.resource === "group") {
      const data = await callOcs(access, buildGroupRequest(config), options);
      const out = config.operation === "getAll" ? unwrapIdList(data, "groups") : data;
      return { port: "out", data: out };
    }

    const userId = await resolveUserId(access, options);
    if (config.resource === "folder") {
      return { port: "out", data: await runFolder(access, userId, config, options) };
    }
    if (config.resource === "trashbin") {
      return { port: "out", data: await runTrashbin(access, userId, config, options) };
    }
    return { port: "out", data: await runFile(access, userId, config, input, options) };
  },
});
