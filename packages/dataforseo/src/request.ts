// SPDX-License-Identifier: AGPL-3.0-only
import { type DataForSeoConfig, decodeOption } from "./config";
import type { ApiSpec, Entry, EntryOptions, FieldSpec, OperationSpec } from "./spec";

/** One body object of a request. DataForSEO takes a list of these. */
export type Body = Record<string, unknown>;

/** The DataForSEO calls for one operation, without the network. */
export type RequestPlan = {
  mode: OperationSpec["mode"];
  /** The POST path. For a crawl this is the path of the query after the crawl. */
  path: string;
  body: Body[];
  /** `task`: the GET path. The task ID goes at the end. */
  get?: string;
  /** `crawl`: the crawl task. */
  crawl?: { path: string; body: Body[] };
};

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const SORT_MSG = "You can set no more than three sorting rules";

/** A value that is not empty: not missing, not null, and not an empty text. */
const present = (value: unknown): boolean => value !== undefined && value !== null && value !== "";

/** The items of a group field, as in `{ values: [{ value: "a" }] }`. */
function itemsOf(value: unknown): Row[] {
  if (!isRow(value)) return [];
  for (const items of Object.values(value)) {
    if (Array.isArray(items)) return items.filter(isRow);
  }
  return [];
}

/** The values of a list of `{ value }` items. */
const valuesOf = (value: unknown): unknown[] => itemsOf(value).map((item) => item.value);

/** A JSON text that holds a list. An empty text is an empty list. */
function jsonList(value: unknown, message: string): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || value.trim() === "") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    throw new Error(message);
  }
}

function orderByOf(value: unknown, max: number | undefined): string[] {
  const rules = itemsOf(value)
    .filter((item) => item.fieldName)
    .map((item) => `${String(item.fieldName)},${String(item.direction)}`);
  if (max !== undefined && rules.length > max) throw new Error(SORT_MSG);
  return rules;
}

/** `{ first: second }` from items with two fields. The first field is the name. */
function pairsOf(value: unknown): Row {
  const result: Row = {};
  for (const item of itemsOf(value)) {
    const [first, second] = Object.values(item);
    if (first !== undefined && first !== null) result[String(first)] = second;
  }
  return result;
}

/** The targets for LLM mentions. A target has a domain, or a keyword. */
function llmTargetOf(value: unknown): Row[] {
  return itemsOf(value).map((item) => {
    const scope = Array.isArray(item.search_scope) && item.search_scope.length > 0;
    if (item.domain) {
      return {
        domain: item.domain,
        search_filter: item.search_filter || undefined,
        search_scope: scope ? item.search_scope : undefined,
        include_subdomains: item.include_subdomains,
      };
    }
    return {
      keyword: item.keyword || undefined,
      search_filter: item.search_filter || undefined,
      search_scope: scope ? item.search_scope : undefined,
      match_type: item.match_type || undefined,
    };
  });
}

/** An object with the keys that have a value. A body does not hold empty values. */
export function compact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compact);
  if (!isRow(value)) return value;
  const result: Row = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined || item === null) continue;
    result[key] = compact(item);
  }
  return result;
}

type Reader = (key: string) => unknown;

/** The value of one body entry. `undefined` means: leave the key out. */
function entryValue(
  kind: Entry[1],
  from: string,
  options: EntryOptions | undefined,
  read: Reader,
  operation: string,
): unknown {
  const value = read(from);
  const o = options ?? {};
  switch (kind) {
    case "raw":
    case "nullish":
    case "langNull":
      return present(value) ? value : undefined;
    case "or":
      return value ? value : undefined;
    case "notEmpty":
      return value !== "" && value !== undefined && value !== null ? value : undefined;
    case "filters": {
      if (o.ifTruthy && !value) return undefined;
      const list = jsonList(value, o.msg ?? "Invalid Filters value");
      return list.length > 0 ? list : undefined;
    }
    case "orderBy": {
      const rules = orderByOf(value, o.max);
      return rules.length > 0 ? rules : undefined;
    }
    case "multi": {
      const list = Array.isArray(value) ? value : [];
      if (o.max !== undefined && list.length > o.max) throw new Error(SORT_MSG);
      return list.length > 0 ? list : undefined;
    }
    case "list": {
      const list = valuesOf(value);
      if (o.max !== undefined && list.length > o.max) {
        throw new Error(o.msg ?? `You can set no more than ${o.max} values`);
      }
      return list.length > 0 ? list : undefined;
    }
    case "modeList": {
      const mode = read(o.mode ?? "") || o.def;
      const list =
        mode === o.manual
          ? valuesOf(value)
          : jsonList(read(o.json ?? ""), `${operation}: the JSON list is not valid`);
      return list.length > 0 || o.always ? list : undefined;
    }
    case "indexed": {
      const result: Row = {};
      valuesOf(value).forEach((item, index) => {
        result[String(index + 1)] = item;
      });
      return result;
    }
    case "pairs": {
      const result = pairsOf(value);
      return Object.keys(result).length > 0 ? result : undefined;
    }
    case "llmTarget":
      return llmTargetOf(value);
    case "values": {
      const items = itemsOf(value);
      return items.length > 0 ? items : undefined;
    }
    case "when": {
      const by = read(o.by ?? "");
      const hit = o.is === undefined ? Boolean(by) : by === o.is;
      return hit ? value : undefined;
    }
    case "dateOnly": {
      if (typeof value !== "string" || value === "") return undefined;
      return value.split("T")[0] || undefined;
    }
    default:
      return undefined;
  }
}

const customKeys = {
  pageAudit: {
    base: [
      "url",
      "load_resources",
      "enable_javascript",
      "enable_browser_rendering",
      "enable_xhr",
      "validate_micromarkup",
    ],
    more: "additionalFieldsPageAudit",
  },
  parsePage: {
    base: ["url", "enable_javascript", "enable_browser_rendering", "enable_xhr"],
    more: "additionalFieldsParsePage",
  },
} as const;

const CROSS_TARGETS = [1, 2, 3, 4, 5];

/**
 * The needed fields of an operation. Only a field that the operation always sends (kind `raw`)
 * is checked, so an empty one gives a clear error here, and not an error from DataForSEO. The
 * other fields are optional in the request, also when the table marks them as needed.
 */
function checkRequired(spec: ApiSpec, op: OperationSpec, config: DataForSeoConfig): void {
  const entries = op.mode === "crawl" ? [...op.body, ...(spec.crawl?.body ?? [])] : op.body;
  const sent = new Set(entries.filter(([, kind]) => kind === "raw").map(([, , from]) => from));
  if (op.custom === "pageAudit" || op.custom === "parsePage") sent.add("url");
  for (const field of spec.fields) {
    if (!field.req || !sent.has(field.key) || !field.ops?.includes(op.value)) continue;
    if (field.req !== true && !field.req.includes(op.value)) continue;
    const shown = Object.entries(field.when ?? {}).every(([key, list]) =>
      list.map(String).includes(String(config[key])),
    );
    if (!shown) continue;
    const value = config[field.key];
    const empty =
      value === undefined ||
      value === null ||
      value === "" ||
      (Array.isArray(value) && value.length === 0) ||
      (field.type === "group" && itemsOf(value).length === 0);
    if (empty) throw new Error(`DataForSEO ${op.value} needs "${field.title}"`);
  }
}

const fieldsOf = new WeakMap<ApiSpec, Map<string, FieldSpec>>();
function fieldMap(spec: ApiSpec): Map<string, FieldSpec> {
  let map = fieldsOf.get(spec);
  if (!map) {
    map = new Map(spec.fields.map((field) => [field.key, field]));
    fieldsOf.set(spec, map);
  }
  return map;
}

function entriesToBody(entries: readonly Entry[], read: Reader, operation: string): Body {
  const body: Body = {};
  for (const [to, kind, from, options] of entries) {
    if (kind === "custom") continue;
    const value = entryValue(kind, from, options, read, operation);
    if (value !== undefined) body[to] = value;
  }
  return body;
}

/** The body fields that come from a set of optional fields. */
function extraFields(value: unknown): Body {
  const result: Body = {};
  if (!isRow(value)) return result;
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined || item === null) continue;
    if (key === "checks_threshold") {
      const pairs = pairsOf(item);
      if (Object.keys(pairs).length > 0) result[key] = pairs;
    } else {
      result[key] = item;
    }
  }
  return result;
}

/** The body of the operations that the table cannot describe. */
function customBody(op: OperationSpec, read: Reader, base: Body): Body {
  if (op.custom === "pageAudit" || op.custom === "parsePage") {
    const keys = customKeys[op.custom];
    const body: Body = {};
    for (const key of keys.base) body[key] = read(key);
    return { ...body, ...extraFields(read(keys.more)) };
  }
  // crossAggregated: up to five targets, each with a name
  const targets: Row[] = [];
  for (const index of CROSS_TARGETS) {
    const key = read(`aggregation_key${index}`);
    if (key) targets.push({ aggregation_key: key, target: llmTargetOf(read(`target${index}`)) });
  }
  return { targets, ...base };
}

/** The DataForSEO calls for one operation of a node. */
export function buildRequest(spec: ApiSpec, config: DataForSeoConfig): RequestPlan {
  const operation = String(config.operation);
  const op = spec.operations.find((item) => item.value === operation);
  if (!op) throw new Error(`DataForSEO does not know the operation "${operation}"`);
  if (op.resource !== undefined && config.resource !== op.resource) {
    throw new Error(`"${operation}" is not an operation of "${String(config.resource)}"`);
  }
  checkRequired(spec, op, config);
  const fields = fieldMap(spec);
  const read: Reader = (key) => {
    const field = fields.get(key);
    const value = config[key];
    return field ? decodeOption(field, value) : value;
  };
  const base = entriesToBody(op.body, read, operation);
  const body = compact(op.custom ? customBody(op, read, base) : base);
  const plan: RequestPlan = { mode: op.mode, path: op.path, body: [body as Body] };
  if (op.get) plan.get = op.get;
  if (op.mode === "crawl") {
    if (!spec.crawl) throw new Error(`The spec ${spec.type} has no crawl task`);
    plan.crawl = {
      path: spec.crawl.path,
      body: [compact(entriesToBody(spec.crawl.body, read, operation)) as Body],
    };
  }
  return plan;
}
