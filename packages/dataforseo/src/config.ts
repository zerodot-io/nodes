// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";
import type { ApiSpec, FieldSpec, ItemField, Option, Scalar } from "./spec";

type Shape = Record<string, z.ZodType>;

/** The config of a node. The keys depend on the spec, so the type is open. */
export type DataForSeoConfig = Record<string, unknown>;

export type NodeConfigSchema = z.ZodType<DataForSeoConfig, Record<string, unknown>>;

const meta = (title: string, description: string | undefined, extra: Record<string, unknown>) => ({
  title,
  ...(description ? { description } : {}),
  ...extra,
});

/** Option values go in the config as text, so a number or a boolean option is saved as text. */
const valuesOf = (options: Option[]): [string, ...string[]] => {
  const values = options.map((option) => String(option.value));
  const [first, ...rest] = values;
  return [first ?? "", ...rest];
};

const labelsOf = (options: Option[]) =>
  Object.fromEntries(options.map((option) => [String(option.value), option.label]));

const hintsOf = (options: Option[]) =>
  Object.fromEntries(
    options.filter((option) => option.hint).map((option) => [String(option.value), option.hint]),
  );

const optionMeta = (options: Option[]) => ({
  labels: labelsOf(options),
  ...(options.some((option) => option.hint) ? { hints: hintsOf(options) } : {}),
});

const numberOf = (field: { int?: boolean; min?: number; max?: number }) => {
  let schema = z.number();
  if (field.int) schema = schema.int();
  if (field.min !== undefined) schema = schema.min(field.min);
  if (field.max !== undefined) schema = schema.max(field.max);
  return schema;
};

/** The schema of a field in a group item. */
function itemType(field: ItemField): z.ZodType {
  const options = field.options ?? [];
  switch (field.type) {
    case "number":
      return numberOf({})
        .optional()
        .meta(meta(field.title, field.description, {}));
    case "boolean":
      return z
        .boolean()
        .default(field.default === true)
        .meta(meta(field.title, field.description, {}));
    case "options":
      return z
        .enum(valuesOf(options))
        .default(String(field.default ?? options[0]?.value ?? ""))
        .meta(meta(field.title, field.description, optionMeta(options)));
    case "multi":
      return z
        .array(z.enum(valuesOf(options)))
        .default([])
        .meta(meta(field.title, field.description, optionMeta(options)));
    default:
      return z
        .string()
        .default(typeof field.default === "string" ? field.default : "")
        .meta(meta(field.title, field.description, {}));
  }
}

function groupType(field: FieldSpec): z.ZodType {
  const group = field.group ?? "values";
  const shape: Shape = {};
  for (const item of field.items ?? []) shape[item.key] = itemType(item);
  return z.object({ [group]: z.array(z.object(shape)).default([]) });
}

/** A field with no show rules and no default. Used inside an object field. */
function subType(field: FieldSpec): z.ZodType {
  return fieldType(field, true);
}

function fieldType(
  field: FieldSpec,
  inner = false,
  rules: Record<string, unknown> = {},
): z.ZodType {
  const options = field.options ?? [];
  const info = (extra: Record<string, unknown>) =>
    meta(field.title, field.description, { ...extra, ...rules });
  const ui = field.ui ? { ui: field.ui } : {};
  // A field in an object has no default: the user adds it, or it stays out of the body.
  const finish = (schema: z.ZodType, fallback: unknown, extra: Record<string, unknown>) =>
    (inner ? schema.optional() : schema.default(fallback)).meta(info(extra));
  switch (field.type) {
    case "number": {
      const base = numberOf(field);
      if (inner || field.default === null || field.default === undefined) {
        return base.optional().meta(info({}));
      }
      return base.default(Number(field.default)).meta(info({}));
    }
    case "boolean":
      return finish(z.boolean(), field.default === true, {});
    case "options":
      return finish(
        z.enum(valuesOf(options)),
        String(field.default ?? options[0]?.value ?? ""),
        optionMeta(options),
      );
    case "multi":
      return finish(z.array(z.enum(valuesOf(options))), [], optionMeta(options));
    case "group":
      return finish(groupType(field), { [field.group ?? "values"]: [] }, {});
    case "object": {
      const shape: Shape = {};
      for (const sub of field.fields ?? []) shape[sub.key] = subType(sub);
      return finish(z.object(shape), {}, {});
    }
    default:
      return finish(z.string(), typeof field.default === "string" ? field.default : "", ui);
  }
}

/**
 * The operations that need a field, as `checkRequired` in `request.ts` does: only a field that
 * the operation always sends (kind `raw`) stops a run when it is empty.
 */
function requiredRules(spec: ApiSpec, field: FieldSpec): Record<string, unknown> {
  const { req } = field;
  if (!req) return {};
  const operation = spec.operations
    .filter((op) => {
      if (!field.ops?.includes(op.value) || (req !== true && !req.includes(op.value))) return false;
      if (field.key === "url" && (op.custom === "pageAudit" || op.custom === "parsePage")) {
        return true;
      }
      const body = op.mode === "crawl" ? [...op.body, ...(spec.crawl?.body ?? [])] : op.body;
      return body.some(([, kind, from]) => kind === "raw" && from === field.key);
    })
    .map((op) => op.value);
  return operation.length > 0 ? { requiredWhen: { operation } } : {};
}

/** The show rules of a field. A field for all operations has only its extra rules. */
function showRules(field: FieldSpec, allOps: number): Record<string, unknown> {
  const when: Record<string, unknown[]> = { ...(field.when ?? {}) };
  const ops = field.ops ?? [];
  if (ops.length < allOps) when.operation = ops;
  return Object.keys(when).length > 0 ? { showWhen: when } : {};
}

/** The default of a field, as it goes in the default config of the node. */
export function defaultOf(field: FieldSpec): unknown {
  switch (field.type) {
    case "number":
      return field.default === null || field.default === undefined ? undefined : field.default;
    case "boolean":
      return field.default === true;
    case "options":
      return String(field.default ?? field.options?.[0]?.value ?? "");
    case "multi":
      return [];
    case "group":
      return { [field.group ?? "values"]: [] };
    case "object":
      return {};
    default:
      return typeof field.default === "string" ? field.default : "";
  }
}

/** The names of the operations of one resource. */
export const operationsOf = (spec: ApiSpec, resource: string | undefined): string[] =>
  spec.operations.filter((op) => op.resource === resource).map((op) => op.value);

const DEFAULT_TIMEOUT_MS = 30_000;

/** The Zod schema of the config of a node. It follows the spec. */
export function buildConfig(spec: ApiSpec): NodeConfigSchema {
  const shape: Shape = {};
  const first = spec.operations[0];
  if (!first) throw new Error(`The spec ${spec.type} has no operations`);

  const resourceValues = spec.resources?.map((resource) => resource.value);
  if (spec.resources && resourceValues) {
    shape.resource = z
      .enum(valuesOf(spec.resources.map((resource) => ({ value: resource.value, label: "" }))))
      .default(spec.defaults?.resource ?? first.resource ?? resourceValues[0] ?? "")
      .meta({
        title: "Resource",
        labels: Object.fromEntries(
          spec.resources.map((resource) => [resource.value, resource.label]),
        ),
      });
  }
  const operationOptions: Option[] = spec.operations.map((op) => ({
    value: op.value,
    label: opLabel(spec, op.value),
    hint: op.description,
  }));
  shape.operation = z
    .enum(valuesOf(operationOptions))
    .default(spec.defaults?.operation ?? first.value)
    .meta({ title: "Operation", ...optionMeta(operationOptions) });

  for (const field of spec.fields) {
    shape[field.key] = fieldType(field, false, {
      ...showRules(field, spec.operations.length),
      ...requiredRules(spec, field),
    });
  }
  shape.timeoutMs = z
    .number()
    .int()
    .min(1)
    .max(300_000)
    .default(DEFAULT_TIMEOUT_MS)
    .meta({ title: "Timeout (ms)", description: "The time limit of each call to DataForSEO" });

  return z.object(shape).superRefine((config, context) => {
    if (!spec.resources) return;
    const resource = String(config.resource);
    const operation = String(config.operation);
    if (!operationsOf(spec, resource).includes(operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${operation}" is not an operation of "${resource}"`,
      });
    }
  }) as unknown as NodeConfigSchema;
}

/**
 * The label of an operation in the list. When two resources have the same label, the label has
 * the resource in it.
 */
export function opLabel(spec: ApiSpec, value: string): string {
  const op = spec.operations.find((item) => item.value === value);
  if (!op) return value;
  const same = spec.operations.filter((item) => item.label === op.label).length > 1;
  const resource = spec.resources?.find((item) => item.value === op.resource)?.label;
  return same && resource ? `${resource}: ${op.label}` : op.label;
}

/** The label of an action row: the action text, and the resource when two rows have the same text. */
export function actionLabel(spec: ApiSpec, value: string): string {
  const op = spec.operations.find((item) => item.value === value);
  if (!op) return value;
  const same = spec.operations.filter((item) => item.action === op.action).length > 1;
  const resource = spec.resources?.find((item) => item.value === op.resource)?.label;
  return same && resource ? `${op.action} (${resource})` : op.action;
}

/** The default config of a node: every field with its default. */
export function defaultConfigOf(spec: ApiSpec): Record<string, unknown> {
  const first = spec.operations[0];
  const config: Record<string, unknown> = {};
  if (spec.resources) {
    config.resource = spec.defaults?.resource ?? first?.resource ?? spec.resources[0]?.value;
  }
  config.operation = spec.defaults?.operation ?? first?.value;
  for (const field of spec.fields) {
    const value = defaultOf(field);
    if (value !== undefined) config[field.key] = value;
  }
  config.timeoutMs = DEFAULT_TIMEOUT_MS;
  return config;
}

/** Options as a lookup, to read the original value (a number or a boolean) of an option. */
export function decodeOption(field: FieldSpec, raw: unknown): unknown {
  if (field.type !== "options" || !field.options) return raw;
  const hit = field.options.find(
    (option: { value: Scalar }) => String(option.value) === String(raw),
  );
  return hit ? hit.value : raw;
}
