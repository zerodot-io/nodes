// SPDX-License-Identifier: AGPL-3.0-only
// Binds the {{ }} expressions of a query text as parameters. Nothing here connects.
import { type Param, toParam } from "./sql-common";

type SqlParam = Param;
type SqlDriver = "mysql" | "postgres";
export type SqlPlaceholder = { at: number; length: number; identifier: boolean };
export type SqlQuery = { query: string; values: SqlParam[]; placeholders?: SqlPlaceholder[] };

/**
 * The parts of a query text that matter for expressions. At each position the first alternative
 * that matches wins, so a `{{` or `?` inside a string, name or comment is part of that token.
 * An unterminated string, name or comment runs to the end of the text.
 */
const POSTGRES_TOKEN =
  /(?<expression>\{\{[\s\S]*?\}\})|(?<quoted>(?<![\w$\u0080-\uffff])[eE]'(?:[^'\\]|''|\\(?:[\s\S]|$))*(?:'|$)|'(?:[^']|'')*(?:'|$)|"(?:[^"]|"")*(?:"|$))|(?<dollar>(?<![\w$\u0080-\uffff])\$(?:[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$)|(?<comment>--[^\n\r]*)|(?<block>\/\*)/g;
const MYSQL_TOKEN =
  /(?<expression>\{\{[\s\S]*?\}\})|(?<quoted>'(?:[^'\\]|''|\\(?:[\s\S]|$))*(?:'|$)|"(?:[^"\\]|""|\\(?:[\s\S]|$))*(?:"|$)|`(?:[^`]|``)*(?:`|$))|(?<comment>#[^\n]*|--(?=\s|$)[^\n]*|\/\*(?![!+])[\s\S]*?(?:\*\/|$))|(?<mark>\?+)/g;

type Token = { kind: "expression" | "quoted" | "comment" | "mark"; at: number; text: string };

/** The end of a Postgres block comment. These comments can be nested. */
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

function queryTokens(query: string, driver: SqlDriver): Token[] {
  const pattern = new RegExp(driver === "postgres" ? POSTGRES_TOKEN : MYSQL_TOKEN);
  const tokens: Token[] = [];
  for (let match = pattern.exec(query); match; match = pattern.exec(query)) {
    const groups = match.groups ?? {};
    const at = match.index;
    let end = pattern.lastIndex;
    let kind: Token["kind"] = "comment";
    if (groups.expression) kind = "expression";
    else if (groups.quoted) kind = "quoted";
    else if (groups.mark) kind = "mark";
    else if (groups.dollar) {
      kind = "quoted";
      const close = query.indexOf(groups.dollar, end);
      end = close === -1 ? query.length : close + groups.dollar.length;
    } else if (groups.block) end = blockCommentEnd(query, end);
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
 * SQL. It becomes a placeholder, and its value is bound. An array gives one placeholder for each
 * element. An empty array gives NULL. Postgres numbers the expression values after the Query
 * Parameters, so `$1` in the text still means the first Query Parameter. MySQL `?` marks and
 * expressions take values in order. An expression inside quotes or a name is refused, and one
 * inside a comment is left as it is. When the whole query is one expression, its value is the SQL.
 *
 * For MySQL with expressions, `placeholders` says where each value goes. The driver's own search
 * for `?` marks reads comments and double quotes differently, so it is not used then.
 */
export function bindQuery(
  query: string,
  parameters: SqlParam[],
  evaluate: (expression: string) => unknown,
  driver: SqlDriver,
): SqlQuery {
  const whole = WHOLE_EXPRESSION.exec(query)?.[1];
  if (whole) {
    const rendered = evaluate(whole);
    if (typeof rendered !== "string" || !rendered.trim()) {
      throw new Error("The expression in Query did not give SQL text");
    }
    return { query: rendered, values: parameters };
  }

  const numbered = driver === "postgres";
  let sql = "";
  let last = 0;
  let next = 0;
  let expressions = 0;
  const inline: SqlParam[] = [];
  const values: SqlParam[] = [];
  const placeholders: SqlPlaceholder[] = [];
  const mark = (value: SqlParam) => {
    placeholders.push({ at: sql.length, length: 1, identifier: false });
    values.push(value);
    sql += "?";
  };
  for (const token of queryTokens(query, driver)) {
    sql += query.slice(last, token.at);
    last = token.at + token.text.length;
    if (token.kind === "expression") {
      expressions += 1;
      const bound = expressionValues(evaluate(token.text));
      if (bound.length === 0) sql += "NULL";
      for (const [index, value] of bound.entries()) {
        if (index > 0) sql += ", ";
        if (numbered) {
          inline.push(value);
          sql += `$${parameters.length + inline.length}`;
        } else mark(value);
      }
      continue;
    }
    if (token.kind === "quoted" && /\{\{[\s\S]*?\}\}/.test(token.text)) {
      throw new Error(
        "An expression cannot be inside quotes or a name. Move it out and use a parameter instead",
      );
    }
    // `?` takes a value, and `??` takes a name. The driver leaves longer runs as they are.
    if (token.kind === "mark" && token.text.length <= 2 && next < parameters.length) {
      placeholders.push({
        at: sql.length,
        length: token.text.length,
        identifier: token.text.length === 2,
      });
      values.push(parameters[next++] as SqlParam);
    }
    sql += token.text;
  }
  sql += query.slice(last);
  if (numbered) return { query: sql, values: [...parameters, ...inline] };
  const all = [...values, ...parameters.slice(next)];
  return expressions > 0 ? { query: sql, values: all, placeholders } : { query: sql, values: all };
}
