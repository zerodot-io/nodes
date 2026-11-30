// SPDX-License-Identifier: AGPL-3.0-only
import {
  type CallOptions,
  callOcs,
  type DavItem,
  davFileUrl,
  escapeXml,
  MAX_ITEMS,
  type NextcloudAccess,
  NextcloudError,
  normalizeDavPath,
  type OcsRequest,
  parseMultistatus,
  seg,
  sendDav,
} from "./api";
import type { NextcloudConfig } from "./config";

export const PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:prop>
    <d:getlastmodified/>
    <d:getetag/>
    <d:getcontenttype/>
    <d:getcontentlength/>
    <d:resourcetype/>
    <oc:fileid/>
    <oc:id/>
    <oc:permissions/>
    <oc:size/>
    <oc:favorite/>
  </d:prop>
</d:propfind>`;

const TRASH_PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">
  <d:prop>
    <d:getlastmodified/>
    <d:getcontenttype/>
    <d:getcontentlength/>
    <d:resourcetype/>
    <oc:fileid/>
    <oc:size/>
    <nc:trashbin-filename/>
    <nc:trashbin-original-location/>
    <nc:trashbin-deletion-time/>
  </d:prop>
</d:propfind>`;

export const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`"${name}" is needed to ${operation}`);
  return trimmed;
};

const filesMarker = (userId: string) => `/remote.php/dav/files/${userId}/`;
const trashMarker = (userId: string) => `/remote.php/dav/trashbin/${userId}/trash`;

/** Lists files/folders or reads one resource via WebDAV `PROPFIND`. */
export async function propfindFiles(
  access: NextcloudAccess,
  userId: string,
  path: string | undefined,
  depth: "0" | "1" | "infinity",
  options: CallOptions,
): Promise<DavItem[]> {
  const normalized = normalizeDavPath(path);
  const url = davFileUrl(access.baseUrl, userId, normalized);
  const response = await sendDav(
    access,
    {
      method: "PROPFIND",
      url,
      headers: { Depth: depth, "Content-Type": "application/xml; charset=utf-8" },
      body: PROPFIND_BODY,
      action: depth === "0" ? "get the file details" : "list files",
    },
    options,
  );
  const xmlBody = await response.text();
  const skip = depth === "0" ? undefined : normalized;
  return parseMultistatus(xmlBody, filesMarker(userId), skip);
}

/** Creates missing parent folders for a normalized path using `MKCOL`. */
export async function ensureParentFolders(
  access: NextcloudAccess,
  userId: string,
  normalizedPath: string,
  options: CallOptions,
): Promise<void> {
  const segments = normalizedPath.split("/").filter(Boolean);
  // Only create parent directories, never the final segment itself.
  for (let i = 1; i < segments.length; i++) {
    const parent = segments.slice(0, i).join("/");
    try {
      await sendDav(
        access,
        {
          method: "MKCOL",
          url: `${davFileUrl(access.baseUrl, userId, parent)}/`,
          action: "create parent folder",
        },
        options,
      );
    } catch (error) {
      // SabreDAV returns 405 Method Not Allowed when a collection already exists.
      if (error instanceof NextcloudError && error.status === 405) continue;
      throw error;
    }
  }
}

/** Builds a WebDAV `SEARCH` (RFC 5323) XML body for Nextcloud. */
export function buildSearchXml(
  userId: string,
  options: { path?: string; query?: string; mimeType?: string; limit: number },
): string {
  const scopePath = normalizeDavPath(options.path);
  const encodedScope = scopePath ? `${scopePath.split("/").map(seg).join("/")}/` : "";
  const scopeHref = `/files/${seg(userId)}/${encodedScope}`;

  const conditions: string[] = [];
  const query = options.query?.trim();
  if (query) {
    const pattern = query.includes("%") ? query : `%${query}%`;
    conditions.push(
      `<d:like><d:prop><d:displayname/></d:prop><d:literal>${escapeXml(pattern)}</d:literal></d:like>`,
    );
  }
  const mime = options.mimeType?.trim();
  if (mime) {
    conditions.push(
      `<d:like><d:prop><d:getcontenttype/></d:prop><d:literal>${escapeXml(mime)}</d:literal></d:like>`,
    );
  }

  let whereInner: string;
  if (conditions.length === 0) {
    whereInner = "<d:gt><d:prop><oc:fileid/></d:prop><d:literal>0</d:literal></d:gt>";
  } else if (conditions.length === 1) {
    whereInner = conditions[0] as string;
  } else {
    whereInner = `<d:and>${conditions.join("")}</d:and>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<d:searchrequest xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:basicsearch>
    <d:select>
      <d:prop>
        <d:getlastmodified/>
        <d:getetag/>
        <d:getcontenttype/>
        <d:getcontentlength/>
        <d:resourcetype/>
        <oc:fileid/>
        <oc:id/>
        <oc:permissions/>
        <oc:size/>
        <oc:favorite/>
      </d:prop>
    </d:select>
    <d:from>
      <d:scope>
        <d:href>${escapeXml(scopeHref)}</d:href>
        <d:depth>infinity</d:depth>
      </d:scope>
    </d:from>
    <d:where>${whereInner}</d:where>
    <d:limit>
      <d:nresults>${Math.min(Math.max(options.limit, 1), MAX_ITEMS)}</d:nresults>
    </d:limit>
  </d:basicsearch>
</d:searchrequest>`;
}

/** Searches files and folders via WebDAV `SEARCH`. */
export async function searchFiles(
  access: NextcloudAccess,
  userId: string,
  config: NextcloudConfig,
  options: CallOptions,
): Promise<DavItem[]> {
  const limit = config.returnAll ? MAX_ITEMS : config.limit;
  const body = buildSearchXml(userId, {
    path: config.path,
    query: config.query,
    mimeType: config.mimeTypeFilter,
    limit,
  });
  const response = await sendDav(
    access,
    {
      method: "SEARCH",
      url: `${access.baseUrl}/remote.php/dav/`,
      headers: { "Content-Type": "text/xml; charset=utf-8" },
      body,
      action: "search files",
    },
    options,
  );
  const xmlBody = await response.text();
  return parseMultistatus(xmlBody, filesMarker(userId)).slice(0, limit);
}

/** Marks or unmarks a file or folder as favorite using `PROPPATCH`. */
export async function setFavorite(
  access: NextcloudAccess,
  userId: string,
  path: string,
  favorite: boolean,
  options: CallOptions,
): Promise<{ success: true; path: string; favorite: boolean }> {
  const normalized = normalizeDavPath(path);
  const body = `<?xml version="1.0" encoding="utf-8"?>
<d:propertyupdate xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:set>
    <d:prop>
      <oc:favorite>${favorite ? "1" : "0"}</oc:favorite>
    </d:prop>
  </d:set>
</d:propertyupdate>`;
  await sendDav(
    access,
    {
      method: "PROPPATCH",
      url: davFileUrl(access.baseUrl, userId, normalized),
      headers: { "Content-Type": "application/xml; charset=utf-8" },
      body,
      action: "update favorite state",
    },
    options,
  );
  return { success: true, path: `/${normalized}`, favorite };
}

/** Copies or moves a file or folder via WebDAV `COPY` or `MOVE`. */
export async function copyOrMove(
  access: NextcloudAccess,
  userId: string,
  method: "COPY" | "MOVE",
  sourcePath: string,
  destinationPath: string,
  overwrite: boolean,
  options: CallOptions,
): Promise<{ success: true; source: string; destination: string }> {
  const src = normalizeDavPath(sourcePath);
  const dst = normalizeDavPath(destinationPath);
  if (!src) throw new Error('"path" cannot be empty');
  if (!dst) throw new Error('"destinationPath" cannot be empty');
  await sendDav(
    access,
    {
      method,
      url: davFileUrl(access.baseUrl, userId, src),
      headers: {
        Destination: davFileUrl(access.baseUrl, userId, dst),
        Overwrite: overwrite ? "T" : "F",
      },
      action: method === "COPY" ? "copy the item" : "move the item",
    },
    options,
  );
  return { success: true, source: `/${src}`, destination: `/${dst}` };
}

// ---------------------------------------------------------------------------------------------
// Trashbin

function trashItemUrl(baseUrl: string, userId: string, trashItem: string): string {
  const clean = normalizeDavPath(trashItem);
  if (!clean) throw new Error('"trashItem" cannot be empty');
  const encoded = clean.split("/").map(seg).join("/");
  return `${baseUrl}/remote.php/dav/trashbin/${seg(userId)}/trash/${encoded}`;
}

export async function listTrashbin(
  access: NextcloudAccess,
  userId: string,
  limit: number,
  options: CallOptions,
): Promise<DavItem[]> {
  const response = await sendDav(
    access,
    {
      method: "PROPFIND",
      url: `${access.baseUrl}/remote.php/dav/trashbin/${seg(userId)}/trash`,
      headers: { Depth: "1", "Content-Type": "application/xml; charset=utf-8" },
      body: TRASH_PROPFIND_BODY,
      action: "list the trashbin",
    },
    options,
  );
  const xmlBody = await response.text();
  return parseMultistatus(xmlBody, trashMarker(userId), "").slice(0, limit);
}

export async function restoreTrashItem(
  access: NextcloudAccess,
  userId: string,
  trashItem: string,
  options: CallOptions,
): Promise<{ success: true; restored: string }> {
  await sendDav(
    access,
    {
      method: "MOVE",
      url: trashItemUrl(access.baseUrl, userId, trashItem),
      headers: {
        Destination: `${access.baseUrl}/remote.php/dav/trashbin/${seg(userId)}/restore`,
      },
      action: "restore the trashbin item",
    },
    options,
  );
  return { success: true, restored: normalizeDavPath(trashItem) };
}

export async function deleteTrashItem(
  access: NextcloudAccess,
  userId: string,
  trashItem: string,
  options: CallOptions,
): Promise<{ success: true; deleted: string }> {
  await sendDav(
    access,
    {
      method: "DELETE",
      url: trashItemUrl(access.baseUrl, userId, trashItem),
      action: "delete the trashbin item",
    },
    options,
  );
  return { success: true, deleted: normalizeDavPath(trashItem) };
}

export async function emptyTrashbin(
  access: NextcloudAccess,
  userId: string,
  options: CallOptions,
): Promise<{ success: true; emptied: true }> {
  await sendDav(
    access,
    {
      method: "DELETE",
      url: `${access.baseUrl}/remote.php/dav/trashbin/${seg(userId)}/trash`,
      action: "empty the trashbin",
    },
    options,
  );
  return { success: true, emptied: true };
}

// ---------------------------------------------------------------------------------------------
// OCS Shares, Users, and Groups

const SHARES_BASE = "/ocs/v2.php/apps/files_sharing/api/v1/shares";
const USERS_BASE = "/ocs/v1.php/cloud/users";
const GROUPS_BASE = "/ocs/v1.php/cloud/groups";

function sharePathParam(rawPath: string): string {
  const normalized = normalizeDavPath(rawPath);
  return normalized ? `/${normalized}` : "/";
}

function shareFormFields(
  cfg: NextcloudConfig,
): Record<string, string | number | boolean | undefined> {
  return {
    ...(cfg.permissions !== undefined && { permissions: cfg.permissions }),
    ...(cfg.sharePassword !== undefined &&
      cfg.sharePassword !== "" && { password: cfg.sharePassword }),
    ...(cfg.expireDate?.trim() && { expireDate: cfg.expireDate.trim() }),
    ...(cfg.publicUpload !== undefined && { publicUpload: cfg.publicUpload ? "true" : "false" }),
    ...(cfg.note !== undefined && cfg.note !== "" && { note: cfg.note }),
    ...(cfg.label !== undefined && cfg.label !== "" && { label: cfg.label }),
  };
}

export async function runShare(
  access: NextcloudAccess,
  cfg: NextcloudConfig,
  options: CallOptions,
): Promise<unknown> {
  const { operation } = cfg;
  switch (operation) {
    case "create": {
      const path = sharePathParam(need(cfg.path, "path", "create a share"));
      const shareType = Number(cfg.shareType);
      const shareWith =
        cfg.shareType === "3" ? undefined : need(cfg.shareWith, "shareWith", "create this share");
      return await callOcs(
        access,
        {
          method: "POST",
          path: SHARES_BASE,
          form: {
            path,
            shareType,
            ...(shareWith !== undefined && { shareWith }),
            ...shareFormFields(cfg),
          },
          action: "create the share",
        },
        options,
      );
    }
    case "get": {
      const id = need(cfg.shareId, "shareId", "get a share");
      return await callOcs(
        access,
        { method: "GET", path: `${SHARES_BASE}/${seg(id)}`, action: "get the share" },
        options,
      );
    }
    case "getAll": {
      const path = cfg.path?.trim() ? sharePathParam(cfg.path) : undefined;
      return await callOcs(
        access,
        {
          method: "GET",
          path: SHARES_BASE,
          query: {
            ...(path && { path }),
            ...(cfg.reshares && { reshares: "true" }),
            ...(cfg.subfiles && { subfiles: "true" }),
          },
          action: "list shares",
        },
        options,
      );
    }
    case "update": {
      const id = need(cfg.shareId, "shareId", "update a share");
      const form = shareFormFields(cfg);
      if (Object.keys(form).length === 0) {
        throw new Error("Provide at least one field to update on the share");
      }
      return await callOcs(
        access,
        { method: "PUT", path: `${SHARES_BASE}/${seg(id)}`, form, action: "update the share" },
        options,
      );
    }
    case "delete": {
      const id = need(cfg.shareId, "shareId", "delete a share");
      await callOcs(
        access,
        { method: "DELETE", path: `${SHARES_BASE}/${seg(id)}`, action: "delete the share" },
        options,
      );
      return { success: true, id };
    }
  }
  throw new Error(`"${operation}" is not an operation of "share"`);
}

export function buildUserRequest(cfg: NextcloudConfig): OcsRequest {
  const { operation } = cfg;
  switch (operation) {
    case "getCurrent":
      return { method: "GET", path: "/ocs/v1.php/cloud/user", action: "get current user" };
    case "getAll":
      return {
        method: "GET",
        path: USERS_BASE,
        query: {
          ...(cfg.query?.trim() && { search: cfg.query.trim() }),
          limit: cfg.returnAll ? MAX_ITEMS : cfg.limit,
          ...(cfg.offset > 0 && { offset: cfg.offset }),
        },
        action: "list users",
      };
    case "get":
      return {
        method: "GET",
        path: `${USERS_BASE}/${seg(need(cfg.userId, "userId", "get a user"))}`,
        action: "get the user",
      };
    case "create": {
      const userid = need(cfg.userId, "userId", "create a user");
      const groups = cfg.groups
        ?.split(",")
        .map((g) => g.trim())
        .filter(Boolean);
      return {
        method: "POST",
        path: USERS_BASE,
        form: {
          userid,
          ...(cfg.userPassword && { password: cfg.userPassword }),
          ...(cfg.email?.trim() && { email: cfg.email.trim() }),
          ...(cfg.displayName?.trim() && { displayName: cfg.displayName.trim() }),
          ...(groups && groups.length > 0 && { groups }),
          ...(cfg.quota?.trim() && { quota: cfg.quota.trim() }),
          ...(cfg.language?.trim() && { language: cfg.language.trim() }),
        },
        action: "create the user",
      };
    }
    case "update":
      return {
        method: "PUT",
        path: `${USERS_BASE}/${seg(need(cfg.userId, "userId", "update a user"))}`,
        form: {
          key: cfg.updateKey,
          value: need(cfg.updateValue, "updateValue", "update a user"),
        },
        action: "update the user",
      };
    case "enable":
      return {
        method: "PUT",
        path: `${USERS_BASE}/${seg(need(cfg.userId, "userId", "enable a user"))}/enable`,
        action: "enable the user",
      };
    case "disable":
      return {
        method: "PUT",
        path: `${USERS_BASE}/${seg(need(cfg.userId, "userId", "disable a user"))}/disable`,
        action: "disable the user",
      };
    case "delete":
      return {
        method: "DELETE",
        path: `${USERS_BASE}/${seg(need(cfg.userId, "userId", "delete a user"))}`,
        action: "delete the user",
      };
    case "getGroups":
      return {
        method: "GET",
        path: `${USERS_BASE}/${seg(need(cfg.userId, "userId", "get user groups"))}/groups`,
        action: "get user groups",
      };
    case "addToGroup":
      return {
        method: "POST",
        path: `${USERS_BASE}/${seg(need(cfg.userId, "userId", "add user to a group"))}/groups`,
        form: { groupid: need(cfg.groupId, "groupId", "add user to a group") },
        action: "add user to group",
      };
    case "removeFromGroup":
      return {
        method: "DELETE",
        path: `${USERS_BASE}/${seg(need(cfg.userId, "userId", "remove user from a group"))}/groups`,
        form: { groupid: need(cfg.groupId, "groupId", "remove user from a group") },
        action: "remove user from group",
      };
  }
  throw new Error(`"${operation}" is not an operation of "user"`);
}

export function buildGroupRequest(cfg: NextcloudConfig): OcsRequest {
  const { operation } = cfg;
  switch (operation) {
    case "getAll":
      return {
        method: "GET",
        path: GROUPS_BASE,
        query: {
          ...(cfg.query?.trim() && { search: cfg.query.trim() }),
          limit: cfg.returnAll ? MAX_ITEMS : cfg.limit,
          ...(cfg.offset > 0 && { offset: cfg.offset }),
        },
        action: "list groups",
      };
    case "getMembers":
      return {
        method: "GET",
        path: `${GROUPS_BASE}/${seg(need(cfg.groupId, "groupId", "get group members"))}`,
        action: "get group members",
      };
    case "create":
      return {
        method: "POST",
        path: GROUPS_BASE,
        form: { groupid: need(cfg.groupId, "groupId", "create a group") },
        action: "create the group",
      };
    case "delete":
      return {
        method: "DELETE",
        path: `${GROUPS_BASE}/${seg(need(cfg.groupId, "groupId", "delete a group"))}`,
        action: "delete the group",
      };
  }
  throw new Error(`"${operation}" is not an operation of "group"`);
}
