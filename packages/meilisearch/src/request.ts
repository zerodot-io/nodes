// SPDX-License-Identifier: AGPL-3.0-only
import type { MeilisearchRequest } from "./api";
import type { MeilisearchConfig } from "./config";

const encode = (value: string | number): string => encodeURIComponent(String(value));

/** The Meilisearch API request for one operation, without the network. */
export function buildRequest(config: MeilisearchConfig): MeilisearchRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "documents.search": {
      const body: Record<string, unknown> = {};
      if (config.q !== undefined) body.q = config.q;
      if (config.limit !== undefined) body.limit = config.limit;
      if (config.offset !== undefined) body.offset = config.offset;
      if (config.filter !== undefined) body.filter = config.filter;
      if (config.sort !== undefined) body.sort = config.sort;
      return {
        method: "POST",
        path: `/indexes/${encode(config.indexUid!)}/search`,
        body,
      };
    }
    case "documents.addOrReplaceDocuments":
      return {
        method: "POST",
        path: `/indexes/${encode(config.indexUid!)}/documents`,
        query: config.primaryKey !== undefined ? { primaryKey: config.primaryKey } : undefined,
        body: config.documents,
      };
    case "documents.addOrUpdateDocuments":
      return {
        method: "PUT",
        path: `/indexes/${encode(config.indexUid!)}/documents`,
        query: config.primaryKey !== undefined ? { primaryKey: config.primaryKey } : undefined,
        body: config.documents,
      };
    case "documents.getDocument":
      return {
        method: "GET",
        path: `/indexes/${encode(config.indexUid!)}/documents/${encode(config.documentId!)}`,
      };
    case "documents.deleteDocument":
      return {
        method: "DELETE",
        path: `/indexes/${encode(config.indexUid!)}/documents/${encode(config.documentId!)}`,
      };
    case "indexes.createIndex": {
      const body: Record<string, unknown> = { uid: config.uid };
      if (config.primaryKey !== undefined) body.primaryKey = config.primaryKey;
      return { method: "POST", path: "/indexes", body };
    }
    case "tasks.getTask":
      return { method: "GET", path: `/tasks/${encode(config.taskUid!)}` };
  }

  throw new Error(`Unknown Meilisearch operation "${op}"`);
}
