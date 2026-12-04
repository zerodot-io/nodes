// SPDX-License-Identifier: AGPL-3.0-only
import type { GrafanaRequest } from "./api";
import type { GrafanaConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Grafana ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const tagsOf = (value: string | undefined): string[] | undefined => {
  const trimmed = optionalString(value);
  if (!trimmed) return undefined;
  const tags = trimmed
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag !== "");
  return tags.length > 0 ? tags : undefined;
};

/** The Grafana API request for one operation, without the network. */
export function buildRequest(config: GrafanaConfig): GrafanaRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "dashboard.getByUid":
      return { method: "GET", path: `/api/dashboards/uid/${id(config.uid, "uid", op)}` };
    case "dashboard.delete":
      return { method: "DELETE", path: `/api/dashboards/uid/${id(config.uid, "uid", op)}` };
    case "dashboard.search": {
      const query: Record<string, string | number | boolean | string[] | undefined> = {
        type: "dash-db",
      };
      const q = optionalString(config.query);
      if (q !== undefined) query.query = q;
      const folderUIDs = optionalString(config.folderUIDs);
      if (folderUIDs !== undefined) query.folderUIDs = folderUIDs;
      if (config.limit !== undefined) query.limit = config.limit;
      if (config.page !== undefined) query.page = config.page;
      return { method: "GET", path: "/api/search", query };
    }
    case "dashboard.createOrUpdate": {
      if (!config.dashboard || typeof config.dashboard !== "object") {
        throw new Error(`Grafana ${op} needs "dashboard"`);
      }
      const body: Record<string, unknown> = {
        dashboard: config.dashboard,
        overwrite: config.overwrite,
      };
      const folderUid = optionalString(config.folderUid);
      if (folderUid !== undefined) body.folderUid = folderUid;
      const message = optionalString(config.message);
      if (message !== undefined) body.message = message;
      return { method: "POST", path: "/api/dashboards/db", body };
    }

    case "folder.list": {
      const query: Record<string, string | number | boolean | string[] | undefined> = {};
      if (config.limit !== undefined) query.limit = config.limit;
      if (config.page !== undefined) query.page = config.page;
      return { method: "GET", path: "/api/folders", query };
    }
    case "folder.getByUid":
      return { method: "GET", path: `/api/folders/${id(config.uid, "uid", op)}` };
    case "folder.create": {
      const body: Record<string, unknown> = {
        title: need(config.title, "title", op),
      };
      const uid = optionalString(config.folderUidForCreate);
      if (uid !== undefined) body.uid = uid;
      return { method: "POST", path: "/api/folders", body };
    }
    case "folder.update": {
      const body: Record<string, unknown> = {
        title: need(config.title, "title", op),
      };
      if (config.version !== undefined) body.version = config.version;
      return { method: "PUT", path: `/api/folders/${id(config.uid, "uid", op)}`, body };
    }
    case "folder.delete":
      return { method: "DELETE", path: `/api/folders/${id(config.uid, "uid", op)}` };

    case "datasource.list":
      return { method: "GET", path: "/api/datasources" };
    case "datasource.getByUid":
      return { method: "GET", path: `/api/datasources/uid/${id(config.uid, "uid", op)}` };
    case "datasource.create": {
      if (!config.datasource || typeof config.datasource !== "object") {
        throw new Error(`Grafana ${op} needs "datasource"`);
      }
      return { method: "POST", path: "/api/datasources", body: config.datasource };
    }
    case "datasource.update": {
      if (!config.datasource || typeof config.datasource !== "object") {
        throw new Error(`Grafana ${op} needs "datasource"`);
      }
      return {
        method: "PUT",
        path: `/api/datasources/uid/${id(config.uid, "uid", op)}`,
        body: config.datasource,
      };
    }
    case "datasource.delete":
      return { method: "DELETE", path: `/api/datasources/uid/${id(config.uid, "uid", op)}` };

    case "annotation.list": {
      const query: Record<string, string | number | boolean | string[] | undefined> = {};
      if (config.from !== undefined) query.from = config.from;
      if (config.to !== undefined) query.to = config.to;
      const dashboardUID = optionalString(config.dashboardUID);
      if (dashboardUID !== undefined) query.dashboardUID = dashboardUID;
      if (config.limit !== undefined) query.limit = config.limit;
      const tags = tagsOf(config.tags);
      if (tags !== undefined) query.tags = tags;
      return { method: "GET", path: "/api/annotations", query };
    }
    case "annotation.create": {
      if (config.time === undefined) throw new Error(`Grafana ${op} needs "time"`);
      const body: Record<string, unknown> = {
        time: config.time,
        text: need(config.text, "text", op),
      };
      const dashboardUID = optionalString(config.dashboardUID);
      if (dashboardUID !== undefined) body.dashboardUID = dashboardUID;
      if (config.panelId !== undefined) body.panelId = config.panelId;
      if (config.timeEnd !== undefined) body.timeEnd = config.timeEnd;
      const tags = tagsOf(config.tags);
      if (tags !== undefined) body.tags = tags;
      return { method: "POST", path: "/api/annotations", body };
    }
    case "annotation.delete":
      if (config.annotationId === undefined) {
        throw new Error(`Grafana ${op} needs "annotationId"`);
      }
      return { method: "DELETE", path: `/api/annotations/${config.annotationId}` };
  }

  throw new Error(`Unknown Grafana operation "${op}"`);
}
