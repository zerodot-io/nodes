// SPDX-License-Identifier: AGPL-3.0-only
import type { AirtableRequest, QueryValue } from "./api";
import type { AirtableConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Airtable ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

function addSort(query: Record<string, QueryValue>, sort: string | undefined, op: string) {
  const raw = optionalString(sort);
  if (!raw) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Airtable ${op} needs "sort" to be valid JSON`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`Airtable ${op} needs "sort" to be a JSON array`);
  }
  parsed.forEach((item, index) => {
    if (typeof item !== "object" || item === null) {
      throw new Error(`Airtable ${op} needs each sort item to be an object`);
    }
    const entry = item as Record<string, unknown>;
    const field = entry.field;
    const direction = entry.direction;
    if (typeof field !== "string" || field.trim() === "") {
      throw new Error(`Airtable ${op} needs each sort item to have a "field"`);
    }
    query[`sort[${index}][field]`] = field;
    if (typeof direction === "string" && direction.trim() !== "") {
      query[`sort[${index}][direction]`] = direction;
    }
  });
}

/** The Airtable API request for one operation, without the network. */
export function buildRequest(config: AirtableConfig): AirtableRequest {
  const op = `${config.resource}.${config.operation}`;
  const baseId = id(config.baseId, "baseId", op);
  const table = id(config.tableIdOrName, "tableIdOrName", op);
  const tablePath = `/${baseId}/${table}`;

  switch (op) {
    case "record.list": {
      const query: Record<string, QueryValue> = {};
      const filterByFormula = optionalString(config.filterByFormula);
      const view = optionalString(config.view);
      if (filterByFormula !== undefined) query.filterByFormula = filterByFormula;
      if (view !== undefined) query.view = view;
      if (config.maxRecords !== undefined) query.maxRecords = config.maxRecords;
      if (config.pageSize !== undefined) query.pageSize = config.pageSize;
      if (config.selectFields?.length) query["fields[]"] = config.selectFields;
      if (config.returnFieldsByFieldId) query.returnFieldsByFieldId = true;
      addSort(query, config.sort, op);
      return { method: "GET", path: tablePath, query };
    }
    case "record.get": {
      const query: Record<string, QueryValue> = {};
      if (config.returnFieldsByFieldId) query.returnFieldsByFieldId = true;
      return {
        method: "GET",
        path: `${tablePath}/${id(config.recordId, "recordId", op)}`,
        query,
      };
    }
    case "record.create": {
      const body: Record<string, unknown> = {
        fields: config.fields ?? {},
      };
      if (config.typecast) body.typecast = true;
      if (config.returnFieldsByFieldId) body.returnFieldsByFieldId = true;
      return { method: "POST", path: tablePath, body };
    }
    case "record.update": {
      const body: Record<string, unknown> = {
        fields: config.fields ?? {},
      };
      if (config.typecast) body.typecast = true;
      if (config.returnFieldsByFieldId) body.returnFieldsByFieldId = true;
      return {
        method: "PATCH",
        path: `${tablePath}/${id(config.recordId, "recordId", op)}`,
        body,
      };
    }
    case "record.delete": {
      return {
        method: "DELETE",
        path: tablePath,
        query: {
          "records[]": [need(config.recordId, "recordId", op)],
        },
      };
    }
  }

  throw new Error(`Unknown Airtable operation "${op}"`);
}
