// SPDX-License-Identifier: AGPL-3.0-only
// Stops a label that reads as a code name, such as "helloLabel" or "hello_label".
// Build the packages first (`pnpm run build`). Run: `pnpm run check-labels`.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");

// A word with an underscore between letters, or a lower-case word with a capital inside.
const CODE_NAME = /(?<![\w$.@/-])(?:[A-Za-z]+_\w+|[a-z]{2,}[A-Z]\w*)/g;
// Names that a service writes in this form. Add a word only when the service uses it.
const ALLOWED = new Set(["macOS"]);

const problems = [];
let count = 0;

function check(where, text) {
  if (typeof text !== "string") return;
  count += 1;
  const words = (text.match(CODE_NAME) ?? []).filter((word) => !ALLOWED.has(word));
  if (words.length > 0) problems.push(`${where}: "${text}"`);
}

// Checks the `title` and the `labels` of a JSON schema and of all schemas in it.
function walk(where, schema) {
  if (Array.isArray(schema)) {
    for (const item of schema) walk(where, item);
    return;
  }
  if (typeof schema !== "object" || schema === null) return;
  check(`${where} title`, schema.title);
  for (const [value, label] of Object.entries(schema.labels ?? {}))
    check(`${where} label of "${value}"`, label);
  for (const [key, value] of Object.entries(schema.properties ?? {}))
    walk(`${where}.${key}`, value);
  for (const key of ["items", "anyOf", "oneOf", "allOf", "additionalProperties"])
    walk(where, schema[key]);
}

const schemaOf = (schema) => schema?.toJSONSchema?.({ io: "input", unrepresentable: "any" });

for (const folder of readdirSync(join(root, "packages")).sort()) {
  const dir = join(root, "packages", folder);
  const json = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const entry = typeof json.exports === "string" ? json.exports : json.exports?.["."];
  if (!json.zerodot?.sdk || !entry) continue;
  const loaded = await import(pathToFileURL(join(dir, entry)).href);
  check(`${folder} package label`, json.zerodot.label);
  for (const node of loaded.nodes ?? []) {
    check(`${node.type} label`, node.label);
    for (const action of node.actions ?? []) check(`${node.type} action`, action.label);
    walk(node.type, schemaOf(node.config));
  }
  for (const credential of loaded.credentialTypes ?? []) {
    check(`${credential.type} label`, credential.label);
    walk(credential.type, schemaOf(credential.fields));
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(
    `${problems.length} label(s) read as code names. Write words, such as "Hello Label".`,
  );
  process.exit(1);
}
console.log(`check-labels: ${count} label(s) are correct`);
