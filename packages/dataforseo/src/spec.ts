// SPDX-License-Identifier: AGPL-3.0-only

// One node of this package is one `ApiSpec`: a table of operations, endpoints, and fields.
// The code in `config.ts`, `request.ts`, and `node.ts` reads the table. It has no code for one API.

export type Scalar = string | number | boolean;

export type Option = { value: Scalar; label: string; hint?: string };

/** A field inside a group (a list of items). */
export type ItemField = {
  key: string;
  type: "string" | "number" | "boolean" | "options" | "multi";
  title: string;
  description?: string;
  default?: Scalar | Scalar[];
  options?: Option[];
};

export type FieldType = "string" | "number" | "boolean" | "options" | "multi" | "group" | "object";

export type FieldSpec = {
  /** The key in the config. */
  key: string;
  type: FieldType;
  title: string;
  description?: string;
  /** `null`: a number with no default. */
  default?: Scalar | Scalar[] | null;
  /** For `options` and `multi`. */
  options?: Option[];
  min?: number;
  max?: number;
  int?: boolean;
  /** `code`: the editor shows a code box. Used for JSON text. */
  ui?: "code";
  /** `group`: a list of items. The items are in this key, as in `{ values: [{ value: "a" }] }`. */
  group?: string;
  items?: ItemField[];
  /** `object`: a set of optional fields. */
  fields?: FieldSpec[];
  /** The operations that show the field. A sub-field has none. */
  ops?: string[];
  /** The field is required: for all operations (`true`), or for these. */
  req?: true | string[];
  /** More show rules, as `{ input_mode: ["manual"] }`. */
  when?: Record<string, Scalar[]>;
};

/**
 * How a config value goes into the request body.
 *
 * - `raw`: send it, unless it is empty.
 * - `or`: send it when it is truthy.
 * - `nullish`: send it, unless it is empty.
 * - `notEmpty`: send it, unless it is the empty option.
 * - `filters`: JSON text of a filter list. Send the list when it has items.
 * - `orderBy`: a list of sort rules. Sent as `field,direction` texts.
 * - `multi`: a list of selected options.
 * - `list`: a list of `{ value }` items. Sent as a list of the values.
 * - `modeList`: the list from the items, or from JSON text, by a mode field.
 * - `indexed`: a list of `{ value }` items. Sent as `{ "1": value, "2": value }`.
 * - `pairs`: a list of two-field items. Sent as `{ first: second }`.
 * - `llmTarget`: a list of targets for LLM mentions.
 * - `values`: the items of a group, sent as they are.
 * - `when`: send the value only when another field has a value.
 * - `langNull`: send it, unless it is empty.
 * - `dateOnly`: the date part of a date and time text.
 * - `custom`: the operation builds this part in code (see `request.ts`).
 */
export type Kind =
  | "raw"
  | "or"
  | "nullish"
  | "notEmpty"
  | "filters"
  | "orderBy"
  | "multi"
  | "list"
  | "modeList"
  | "indexed"
  | "pairs"
  | "llmTarget"
  | "values"
  | "when"
  | "langNull"
  | "dateOnly"
  | "custom";

export type EntryOptions = {
  /** The most items. More items is an error. */
  max?: number;
  /** The error text. `list`: more items than `max`. `filters`: text that is not JSON. */
  msg?: string;
  /** `filters`: read the text only when it is not empty. */
  ifTruthy?: boolean;
  /** `when`: the key of the other field. */
  by?: string;
  /** `when`: the value of the other field. Without it, any truthy value. */
  is?: string;
  /** `modeList`: the key of the mode field, the mode of the items, and the key of the JSON field. */
  mode?: string;
  manual?: string;
  json?: string;
  def?: string;
  /** `modeList`: send the list also when it is empty. */
  always?: boolean;
};

/** `[body key, kind, config key, options]` */
export type Entry = readonly [to: string, kind: Kind, from: string, options?: EntryOptions];

export type OperationSpec = {
  value: string;
  label: string;
  /** The words of the node list, such as "Get products advanced". */
  action: string;
  description?: string;
  resource?: string;
  /**
   * `live`: one POST call.
   * `task`: POST a task to `path`, then GET `get` + the task ID until the task is ready.
   * `crawl`: POST the crawl task of `crawl`, then POST `path` with the task ID until it is ready.
   */
  mode: "live" | "task" | "crawl";
  path: string;
  get?: string;
  custom?: "pageAudit" | "parsePage" | "crossAggregated";
  body: Entry[];
};

export type ApiSpec = {
  /** The node type, such as `dataforseo.serp`. */
  type: string;
  label: string;
  resources?: { value: string; label: string }[];
  /** The resource and the operation of a new node. */
  defaults?: { resource?: string; operation: string };
  operations: OperationSpec[];
  /** The crawl task of the OnPage API. */
  crawl?: { path: string; body: Entry[] };
  fields: FieldSpec[];
};
