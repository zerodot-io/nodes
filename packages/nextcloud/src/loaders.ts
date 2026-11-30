// SPDX-License-Identifier: AGPL-3.0-only
import type { LoadedOption, LoadOptionsContext, LoadOptionsResult } from "@zerodot/node-sdk";
import { callOcs, nextcloudAccess, resolveUserId } from "./api";
import { listTrashbin } from "./request";

const TIMEOUT_MS = 15_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const byLabel = (a: LoadedOption, b: LoadedOption) => {
  const left = a.label.toLowerCase();
  const right = b.label.toLowerCase();
  return left < right ? -1 : left > right ? 1 : 0;
};

/** Lists Nextcloud users for the `userId` dropdown. */
export async function getUsers(ctx: LoadOptionsContext): Promise<LoadOptionsResult> {
  const access = nextcloudAccess(ctx.credential);
  const data = await callOcs(
    access,
    {
      method: "GET",
      path: "/ocs/v1.php/cloud/users",
      query: { ...(ctx.search?.trim() && { search: ctx.search.trim() }), limit: 100 },
      action: "load users",
    },
    { signal: ctx.signal, timeoutMs: TIMEOUT_MS },
  );
  const users = isRecord(data) && Array.isArray(data.users) ? data.users : [];
  return users
    .filter((id): id is string => typeof id === "string" && id !== "")
    .map((id) => ({ label: id, value: id }))
    .sort(byLabel);
}

/** Lists Nextcloud groups for the `groupId` dropdown. */
export async function getGroups(ctx: LoadOptionsContext): Promise<LoadOptionsResult> {
  const access = nextcloudAccess(ctx.credential);
  const data = await callOcs(
    access,
    {
      method: "GET",
      path: "/ocs/v1.php/cloud/groups",
      query: { ...(ctx.search?.trim() && { search: ctx.search.trim() }), limit: 100 },
      action: "load groups",
    },
    { signal: ctx.signal, timeoutMs: TIMEOUT_MS },
  );
  const groups = isRecord(data) && Array.isArray(data.groups) ? data.groups : [];
  return groups
    .filter((id): id is string => typeof id === "string" && id !== "")
    .map((id) => ({ label: id, value: id }))
    .sort(byLabel);
}

/** Lists existing shares for the `shareId` dropdown. */
export async function getShares(ctx: LoadOptionsContext): Promise<LoadOptionsResult> {
  const access = nextcloudAccess(ctx.credential);
  const data = await callOcs(
    access,
    {
      method: "GET",
      path: "/ocs/v2.php/apps/files_sharing/api/v1/shares",
      action: "load shares",
    },
    { signal: ctx.signal, timeoutMs: TIMEOUT_MS },
  );
  const shares = Array.isArray(data) ? data : [];
  return shares
    .filter((item): item is Record<string, unknown> => isRecord(item) && item.id !== undefined)
    .map((item) => {
      const id = String(item.id);
      const path = typeof item.path === "string" ? item.path : "";
      const target =
        typeof item.share_with === "string" && item.share_with ? ` (${item.share_with})` : "";
      return {
        label: path ? `${path}${target} [#${id}]` : `#${id}`,
        value: id,
      };
    })
    .sort(byLabel);
}

/** Lists trashed items for the `trashItem` dropdown. */
export async function getTrashItems(ctx: LoadOptionsContext): Promise<LoadOptionsResult> {
  const options = { signal: ctx.signal, timeoutMs: TIMEOUT_MS };
  const access = nextcloudAccess(ctx.credential);
  const userId = await resolveUserId(access, options);
  const items = await listTrashbin(access, userId, 200, options);
  return items
    .map((item) => {
      const raw = item.path.replace(/^\/+/, "");
      const label = item.trashbinOriginalLocation
        ? `${item.trashbinOriginalLocation} (${raw})`
        : item.trashbinFilename || raw;
      return { label, value: raw };
    })
    .filter((option) => option.value !== "")
    .sort(byLabel);
}
