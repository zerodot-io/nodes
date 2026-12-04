// SPDX-License-Identifier: AGPL-3.0-only
// Binds the {{ }} expressions of a query text as parameters. Nothing here connects.
import { type Param, toParam } from "./sql-common";

type SqlParam = Param;
type SqlQuery = { query: string; values: SqlParam[] };

/**
 * The parts of a query text that matter for expressions. At each position the first alternative
 * that matches wins, so a `{{` inside a string, name or comment is part of that token. An
 * unterminated string, name or comment runs to the end of the text.
 */
const MSSQL_TOKEN =
  /(?<expression>\{\{[\s\S]*?\}\})|(?<quoted>'(?:[^']|'')*(?:'|$)|"(?:[^"]|"")*(?:"|$)|\[(?:[^\]]|\]\])*(?:\]|$))|(?<comment>--[^\n\r]*)|(?<block>\/\*)/g;

type Token = { kind: "expression" | "quoted" | "comment"; at: number; text: string };

/** The end of a block comment. These comments can be nested. */
function blockCommentEnd(query: string, from: number): number {
  const edge = /\/\*|\*\//g;
  edge.lastIndex = from;
  let depth = 1;
  while (depth > 0) {
    const match = edge.exec(query);
    if (!match) return query.length;
    depth += match[0] === "/*" ? 1 : -1;
  }
  return edge.lastIndex;
}

function queryTokens(query: string): Token[] {
  const pattern = new RegExp(MSSQL_TOKEN);
  const tokens: Token[] = [];
  for (let match = pattern.exec(query); match; match = pattern.exec(query)) {
    const groups = match.groups ?? {};
    const at = match.index;
    let end = pattern.lastIndex;
    let kind: Token["kind"] = "comment";
    if (groups.expression) kind = "expression";
    else if (groups.quoted) kind = "quoted";
    else if (groups.block) end = blockCommentEnd(query, end);
    pattern.lastIndex = end;
    tokens.push({ kind, at, text: query.slice(at, end) });
  }
  return tokens;
}

/** The values of one expression in the query text. An array gives one value for each element. */
function expressionValues(evaluated: unknown): SqlParam[] {
  return Array.isArray(evaluated)
    ? evaluated.map((element) => toParam(element))
    : [toParam(evaluated)];
}

/** The whole query is one expression, so the expression gives the SQL text. */
const WHOLE_EXPRESSION = /^\s*(\{\{(?:(?!\}\})[\s\S])*\}\})\s*;?\s*$/;

/**
 * The query text as SQL, with the values. An expression in the query text is not written into the
 * SQL. It becomes an `@pN` parameter, numbered after the Query Parameters, and its value is bound.
 * An array gives one parameter for each element. An empty array gives NULL. An expression inside
 * quotes or a name is refused, and one inside a comment is left as it is. When the whole query is
 * one expression, its value is the SQL.
 */
export function bindQuery(
  query: string,
  parameters: SqlParam[],
  evaluate: (expression: string) => unknown,
): SqlQuery {
  const whole = WHOLE_EXPRESSION.exec(query)?.[1];
  if (whole) {
    const rendered = evaluate(whole);
    if (typeof rendered !== "string" || !rendered.trim()) {
      throw new Error("The expression in Query did not give SQL text");
    }
    return { query: rendered, values: parameters };
  }

  let sql = "";
  let last = 0;
  const values: SqlParam[] = [...parameters];
  for (const token of queryTokens(query)) {
    sql += query.slice(last, token.at);
    last = token.at + token.text.length;
    if (token.kind === "expression") {
      const bound = expressionValues(evaluate(token.text));
      if (bound.length === 0) sql += "NULL";
      for (const [index, value] of bound.entries()) {
        if (index > 0) sql += ", ";
        values.push(value);
        sql += `@p${values.length}`;
      }
      continue;
    }
    if (token.kind === "quoted" && /\{\{[\s\S]*?\}\}/.test(token.text)) {
      throw new Error(
        "An expression cannot be inside quotes or a name. Move it out and use a parameter instead",
      );
    }
    sql += token.text;
  }
  return { query: sql + query.slice(last), values };
}
