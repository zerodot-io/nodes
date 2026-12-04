// SPDX-License-Identifier: AGPL-3.0-only
import type { GraphRequest } from "./api";

export const DRIVE_ITEM_FIELDS =
  "id,name,size,file,folder,parentReference,webUrl,createdDateTime,lastModifiedDateTime,@microsoft.graph.downloadUrl";

const seg = encodeURIComponent;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A OneDrive item ID, or `root`. */
export function parseItemId(input: string | undefined, name = "itemId"): string {
  const value = (input ?? "").trim();
  if (!value) throw new Error(`"${name}" is needed`);
  return value;
}

export function parseParentId(input: string | undefined): string {
  const value = (input ?? "").trim();
  return value || "root";
}

/** Encode a drive path as `/root:/a/b:`. */
function pathSegment(path: string): string {
  const clean = path.trim().replace(/^\/+/, "");
  if (!clean) return "/me/drive/root";
  const encoded = clean
    .split("/")
    .filter((part) => part.length > 0)
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `/me/drive/root:/${encoded}:`;
}

/** The Graph path for an item, by ID or by root path. */
export function itemPath(itemId?: string, path?: string): string {
  const id = itemId?.trim();
  if (id) return `/me/drive/items/${seg(id)}`;
  const p = path?.trim();
  if (p) return pathSegment(p);
  throw new Error('"itemId" or "path" is needed');
}

export function childrenPath(parentId?: string): string {
  const parent = parseParentId(parentId);
  if (parent === "root") return "/me/drive/root/children";
  return `/me/drive/items/${seg(parent)}/children`;
}

/** Quote a value for the OData search function: single quotes are doubled. */
export const quoteOData = (value: string) => `'${value.replaceAll("'", "''")}'`;

export const listChildrenRequest = (
  parentId: string | undefined,
  top: number,
  skipToken?: string,
): GraphRequest => ({
  method: "GET",
  path: skipToken ? "" : childrenPath(parentId),
  ...(skipToken
    ? { path: skipToken }
    : {
        query: {
          $select: DRIVE_ITEM_FIELDS,
          $top: String(Math.min(Math.max(top, 1), 200)),
        },
      }),
  action: "list the files",
});

export const getItemRequest = (itemId?: string, path?: string): GraphRequest => ({
  method: "GET",
  path: itemPath(itemId, path),
  query: { $select: DRIVE_ITEM_FIELDS },
  action: "get the file",
});

export const downloadRequest = (itemId?: string, path?: string): GraphRequest => ({
  method: "GET",
  path: `${itemPath(itemId, path)}/content`,
  action: "download the file",
});

export const deleteRequest = (itemId: string): GraphRequest => ({
  method: "DELETE",
  path: `/me/drive/items/${seg(itemId)}`,
  action: "delete the item",
});

export const createFolderRequest = (
  parentId: string | undefined,
  name: string,
  conflictBehavior: "rename" | "fail" | "replace",
): GraphRequest => ({
  method: "POST",
  path: childrenPath(parentId),
  query: { $select: DRIVE_ITEM_FIELDS },
  body: {
    name,
    folder: {},
    "@microsoft.graph.conflictBehavior": conflictBehavior,
  },
  action: "create the folder",
});

/** The largest file that one simple upload takes, 250 MB. Larger files need an upload session. */
export const SIMPLE_UPLOAD_MAX_BYTES = 250 * 1024 * 1024;

export const uploadRequest = (
  parentId: string | undefined,
  name: string,
  bytes: Uint8Array,
): GraphRequest => {
  if (bytes.byteLength > SIMPLE_UPLOAD_MAX_BYTES) {
    const megabytes = (bytes.byteLength / (1024 * 1024)).toFixed(1);
    throw new Error(
      `The file is ${megabytes} MB. One upload takes at most 250 MB, and this node does not create upload sessions for larger files`,
    );
  }
  const parent = parseParentId(parentId);
  const encodedName = name
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const base =
    parent === "root"
      ? `/me/drive/root:/${encodedName}:/content`
      : `/me/drive/items/${seg(parent)}:/${encodedName}:/content`;
  return {
    method: "PUT",
    path: base,
    query: { $select: DRIVE_ITEM_FIELDS },
    bytes,
    contentType: "application/octet-stream",
    action: "upload the file",
  };
};

export const copyRequest = (
  itemId: string,
  destinationParentId: string,
  name?: string,
): GraphRequest => ({
  method: "POST",
  path: `/me/drive/items/${seg(itemId)}/copy`,
  body: {
    parentReference: { id: destinationParentId },
    ...(name ? { name } : {}),
  },
  action: "copy the file",
});

export const moveRequest = (
  itemId: string,
  destinationParentId: string,
  name?: string,
): GraphRequest => ({
  method: "PATCH",
  path: `/me/drive/items/${seg(itemId)}`,
  query: { $select: DRIVE_ITEM_FIELDS },
  body: {
    parentReference: { id: destinationParentId },
    ...(name ? { name } : {}),
  },
  action: "move the file",
});

export const searchRequest = (query: string, top: number, skipToken?: string): GraphRequest => {
  if (skipToken) return { method: "GET", path: skipToken, action: "search the files" };
  const q = encodeURIComponent(quoteOData(query));
  return {
    method: "GET",
    path: `/me/drive/root/search(q=${q})`,
    query: {
      $select: DRIVE_ITEM_FIELDS,
      $top: String(Math.min(Math.max(top, 1), 200)),
    },
    action: "search the files",
  };
};

export type DriveItem = Record<string, unknown>;

/** The items and the next page token in a Graph collection answer. */
export function itemsOf(answer: unknown): { items: DriveItem[]; next?: string } {
  const body = isRecord(answer) ? answer : {};
  const items = Array.isArray(body.value) ? body.value.filter(isRecord) : [];
  const next =
    typeof body["@odata.nextLink"] === "string" ? (body["@odata.nextLink"] as string) : undefined;
  return { items, next };
}
