// SPDX-License-Identifier: AGPL-3.0-only
import type { SyncthingRequest } from "./api";
import type { SyncthingConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Syncthing ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

/** The Syncthing API request for one operation, without the network. */
export function buildRequest(config: SyncthingConfig): SyncthingRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "system.status":
      return {
        method: "GET",
        path: "/rest/system/status",
      };
    case "folder.list":
      return {
        method: "GET",
        path: "/rest/config/folders",
      };
    case "folder.get":
      return {
        method: "GET",
        path: `/rest/config/folders/${id(config.folderId, "folderId", op)}`,
      };
    case "folder.rescan":
      return {
        method: "POST",
        path: "/rest/db/scan",
        query: { folder: need(config.folderId, "folderId", op) },
      };
    case "device.list":
      return {
        method: "GET",
        path: "/rest/config/devices",
      };
    case "device.get":
      return {
        method: "GET",
        path: `/rest/config/devices/${id(config.deviceId, "deviceId", op)}`,
      };
  }

  throw new Error(`Unknown Syncthing operation "${op}"`);
}
