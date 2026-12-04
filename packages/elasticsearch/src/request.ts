// SPDX-License-Identifier: AGPL-3.0-only
import type { ElasticsearchRequest } from "./api";
import type { ElasticsearchConfig } from "./config";

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = text(value);
  if (!trimmed) throw new Error(`Elasticsearch ${operation} needs "${name}"`);
  return trimmed;
};

function parseJson(value: string, name: string, operation: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`Elasticsearch ${operation} needs "${name}" to be valid JSON`);
  }
}

function parseOptionalJson(
  value: string | undefined,
  name: string,
  operation: string,
): unknown | undefined {
  const trimmed = text(value);
  if (!trimmed) return undefined;
  return parseJson(trimmed, name, operation);
}

const indexPath = (index: string): string => `/${encodeURIComponent(index)}`;
const docPath = (index: string, documentId: string): string =>
  `/${encodeURIComponent(index)}/_doc/${encodeURIComponent(documentId)}`;

/** The Elasticsearch REST request for one operation, without the network. */
export function buildRequest(config: ElasticsearchConfig): ElasticsearchRequest {
  const op = `${config.resource}.${config.operation}`;
  const index = need(config.index, "index", op);
  const refresh = text(config.refresh);
  const sourceIncludes = text(config.sourceIncludes);
  const sourceExcludes = text(config.sourceExcludes);

  switch (op) {
    case "document.indexDocument": {
      const document = parseJson(need(config.document, "document", op), "document", op);
      const documentId = text(config.documentId);
      const query: Record<string, string | undefined> = {};
      if (refresh) query.refresh = refresh;
      return {
        method: "POST",
        path: documentId ? docPath(index, documentId) : `${indexPath(index)}/_doc`,
        ...(Object.keys(query).length > 0 ? { query } : {}),
        body: document,
      };
    }
    case "document.get": {
      const documentId = need(config.documentId, "documentId", op);
      const query: Record<string, string | undefined> = {};
      if (sourceIncludes) query._source_includes = sourceIncludes;
      if (sourceExcludes) query._source_excludes = sourceExcludes;
      return {
        method: "GET",
        path: docPath(index, documentId),
        ...(Object.keys(query).length > 0 ? { query } : {}),
      };
    }
    case "document.search": {
      const queryBody = parseJson(need(config.query, "query", op), "query", op);
      const query: Record<string, string | undefined> = {};
      if (sourceIncludes) query._source_includes = sourceIncludes;
      if (sourceExcludes) query._source_excludes = sourceExcludes;
      return {
        method: "POST",
        path: `${indexPath(index)}/_search`,
        ...(Object.keys(query).length > 0 ? { query } : {}),
        body: queryBody,
      };
    }
    case "document.update": {
      const documentId = need(config.documentId, "documentId", op);
      const doc = parseJson(need(config.doc, "doc", op), "doc", op);
      const query: Record<string, string | undefined> = {};
      if (refresh) query.refresh = refresh;
      return {
        method: "POST",
        path: `${indexPath(index)}/_update/${encodeURIComponent(documentId)}`,
        ...(Object.keys(query).length > 0 ? { query } : {}),
        body: { doc },
      };
    }
    case "document.delete": {
      const documentId = need(config.documentId, "documentId", op);
      const query: Record<string, string | undefined> = {};
      if (refresh) query.refresh = refresh;
      return {
        method: "DELETE",
        path: docPath(index, documentId),
        ...(Object.keys(query).length > 0 ? { query } : {}),
      };
    }
    case "index.create": {
      const mappings = parseOptionalJson(config.mappings, "mappings", op);
      const settings = parseOptionalJson(config.settings, "settings", op);
      const query: Record<string, string | undefined> = {};
      if (refresh) query.refresh = refresh;
      const body: Record<string, unknown> = {};
      if (mappings !== undefined) body.mappings = mappings;
      if (settings !== undefined) body.settings = settings;
      return {
        method: "PUT",
        path: indexPath(index),
        ...(Object.keys(query).length > 0 ? { query } : {}),
        ...(Object.keys(body).length > 0 ? { body } : {}),
      };
    }
  }

  throw new Error(`Unknown Elasticsearch operation "${op}"`);
}
