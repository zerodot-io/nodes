// SPDX-License-Identifier: AGPL-3.0-only
// Helpers for query parameters and input cleanup. Nothing here connects.
import { isRecord } from "@zerodot/node-sdk";

export type Param = string | number | boolean | null;
export type Row = Record<string, unknown>;

/** A value for a bind parameter. */
export function toParam(value: unknown): Param {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
}

/** `{ "a": "" }` becomes `{ "a": null }`. The top level only. */
export function replaceEmptyStrings(item: Row): Row {
  return Object.fromEntries(
    Object.entries(item).map(([key, value]) => [key, value === "" ? null : value]),
  );
}

/** Values for parameters from the text of "Query Parameters". Commas split it. */
export function stringToArray(text: string): string[] {
  return text
    .split(",")
    .filter((entry) => entry)
    .map((entry) => entry.trim());
}

/** The `{{ }}` parts of a text. */
export const getResolvables = (text: string): string[] => text.match(/\{\{[\s\S]*?\}\}/g) ?? [];

/**
 * The values for the query parameters of one item. Each expression gives one value, also when
 * the value has commas. An expression that gives a list gives one value for each element. A
 * missing value is NULL. Without an expression the text splits on commas.
 */
export function queryParameterValues(
  raw: string | undefined,
  evaluate: (expression: string) => unknown,
): Param[] {
  if (!raw) return [];
  const resolvables = getResolvables(raw);
  if (resolvables.length === 0) return stringToArray(raw);
  const values: Param[] = [];
  for (const resolvable of resolvables) {
    const evaluated = evaluate(resolvable);
    if (Array.isArray(evaluated)) {
      for (const element of evaluated) {
        if (element === undefined) values.push(null);
        else if (typeof element === "object" && element !== null)
          values.push(JSON.stringify(element));
        else values.push(toParam(element));
      }
    } else if (evaluated === null || evaluated === undefined) {
      values.push(null);
    } else {
      values.push(typeof evaluated === "object" ? JSON.stringify(evaluated) : toParam(evaluated));
    }
  }
  return values;
}

export { isRecord };
