// SPDX-License-Identifier: AGPL-3.0-only
import { type Call, DATASET_TIMEOUT_MS, segment, WEB_FETCH_TIMEOUT_MS, WEB_FETCH_URL } from "./api";
import type { ApifyConfig } from "./config";

/** What the node does for one operation. Each plan starts with one `call`, or is a special case. */
export type Plan =
  /**
   * One call. `output` says where the result is: `data` (object), `data.items` (items), the body
   * as a list (list), or the body as it is (body).
   */
  | { kind: "call"; call: Call; output: "object" | "items" | "list" | "body" }
  /** Starts a run. `buildTag` is for an Actor: the node looks up the build number first. */
  | {
      kind: "run";
      target: "actor" | "actorTask";
      id: string;
      buildTag?: string;
      call: Call;
      wait: boolean;
      dataset: boolean;
    }
  | {
      kind: "server";
      actorId: string;
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
      path: string;
      query: Record<string, unknown>;
      body?: unknown;
    }
  | { kind: "record"; call: Call; storeId: string; recordKey: string };

const need = <T>(value: T | undefined | null, name: string, operation: string): T => {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Apify ${operation} needs "${name}"`);
  }
  return value;
};

/** Where an ID is in a URL of Apify Console. */
const CONSOLE_PATTERNS = {
  actor: /^https:\/\/console\.apify\.com\/actors\/(?!tasks\/|runs\/)([A-Za-z0-9]+)(?:[/?#].*)?$/,
  actorTask: /^https:\/\/console\.apify\.com\/actors\/tasks\/([A-Za-z0-9]+)(?:[/?#].*)?$/,
  run: /^https:\/\/console\.apify\.com\/actors(?:\/[A-Za-z0-9]+)?\/runs\/([A-Za-z0-9]+)(?:[/?#].*)?$/,
} as const;

/** An ID as one path segment. A URL of Apify Console gives its ID. */
function id(
  value: string | undefined,
  name: string,
  operation: string,
  kind?: keyof typeof CONSOLE_PATTERNS,
): string {
  const text = need(value, name, operation).trim();
  const fromUrl = kind ? CONSOLE_PATTERNS[kind].exec(text)?.[1] : undefined;
  return segment(fromUrl ?? text, name);
}

/** The plain ID, before it goes in a path. */
export const rawId = (
  value: string | undefined,
  name: string,
  operation: string,
  kind: keyof typeof CONSOLE_PATTERNS,
): string => decodeURIComponent(id(value, name, operation, kind));

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A JSON text that must be an object (or, with `allowArray`, an array). Empty text is `{}`. */
export function parseJson(
  raw: string | undefined,
  label: string,
  operation: string,
  allowArray = false,
): Record<string, unknown> | unknown[] {
  const content = (raw ?? "").trim();
  if (content === "") return {};
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    value = undefined;
  }
  if (isObject(value) || (allowArray && Array.isArray(value))) return value;
  throw new Error(
    `Apify ${operation}: "${label}" must be a JSON ${allowArray ? "object or array" : "object"}`,
  );
}

/** Field names with commas between, without empty names. */
const names = (text: string): string =>
  text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .join(",");

/** The parameters of a call that starts a run. */
function runQuery(c: ApifyConfig): Call["query"] {
  return {
    timeout: c.timeout,
    memory: Number(c.memory),
    // Empty or 0 means no limit.
    maxTotalChargeUsd:
      c.maxTotalChargeUsd && c.maxTotalChargeUsd > 0 ? c.maxTotalChargeUsd : undefined,
    // The call never waits. The node reads the run until it is over.
    waitForFinish: 0,
  };
}

/** Checks the URL of Web Fetch: http or https, and a host name with a dot. */
function webUrl(value: string | undefined, operation: string): string {
  const text = need(value, "url", operation).trim();
  try {
    const parsed = new URL(text);
    const host = /^(?=.{1,253}$)((?!-)[a-zA-Z0-9-]{1,63}(?<!-)\.)+[a-zA-Z]{2,63}$/;
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      host.test(parsed.hostname)
    ) {
      return text;
    }
  } catch {
    // The error below says what is wrong.
  }
  throw new Error(
    `Apify ${operation}: "${text}" is not a valid URL. Use a full URL with a domain, such as https://example.com`,
  );
}

/** The Apify call for one operation, without the network. */
export function buildRequest(c: ApifyConfig): Plan {
  const op = `${c.resource}.${c.operation}`;
  switch (op) {
    case "actor.run":
    case "actor.runAndGetDataset": {
      const actorId = rawId(c.actorId, "actorId", op, "actor");
      return {
        kind: "run",
        target: "actor",
        id: actorId,
        buildTag: c.build?.trim() || undefined,
        call: {
          method: "POST",
          path: `/v2/acts/${segment(actorId, "actorId")}/runs`,
          query: runQuery(c),
          body: parseJson(c.customBody, "customBody", op),
        },
        wait: c.operation === "runAndGetDataset" || c.waitForFinish,
        dataset: c.operation === "runAndGetDataset",
      };
    }
    case "actorTask.run":
    case "actorTask.runAndGetDataset": {
      const taskId = rawId(c.actorTaskId, "actorTaskId", op, "actorTask");
      return {
        kind: "run",
        target: "actorTask",
        id: taskId,
        call: {
          method: "POST",
          path: `/v2/actor-tasks/${segment(taskId, "actorTaskId")}/runs`,
          query: { ...runQuery(c), build: c.build?.trim() || undefined },
          body: c.useCustomBody ? parseJson(c.customBody, "customBody", op) : {},
        },
        wait: c.operation === "runAndGetDataset" || c.waitForFinish,
        dataset: c.operation === "runAndGetDataset",
      };
    }
    case "actor.sendServerActorRequest": {
      const method = c.endpointMethod;
      const path = c.endpointPath.trim();
      return {
        kind: "server",
        actorId: rawId(c.actorId, "actorId", op, "actor"),
        method,
        // One leading slash. A path with // can look like a URL of another host.
        path: `/${path.replace(/^\/+/, "")}`,
        query: parseJson(c.endpointQuery, "Query Parameters", op) as Record<string, unknown>,
        body: method === "GET" ? undefined : parseJson(c.endpointBody, "Body", op, true),
      };
    }
    case "actor.webFetch": {
      const headers = parseJson(c.headers, "Headers", op) as Record<string, unknown>;
      return {
        kind: "call",
        output: "body",
        call: {
          method: "POST",
          path: "/",
          origin: WEB_FETCH_URL,
          timeoutMs: WEB_FETCH_TIMEOUT_MS,
          body: {
            url: webUrl(c.url, op),
            formats: c.formats,
            ...(Object.keys(headers).length > 0 ? { headers } : {}),
          },
        },
      };
    }
    case "actor.getLastRun":
      return {
        kind: "call",
        output: "object",
        call: {
          method: "GET",
          path: `/v2/acts/${id(c.userActorId, "userActorId", op, "actor")}/runs/last`,
          query: { status: c.status ?? "SUCCEEDED" },
        },
      };
    case "actorRun.get":
      return {
        kind: "call",
        output: "object",
        call: { method: "GET", path: `/v2/actor-runs/${id(c.runId, "runId", op, "run")}` },
      };
    case "actorRun.getMany":
      return {
        kind: "call",
        output: "items",
        call: {
          method: "GET",
          path: "/v2/actor-runs",
          query: {
            limit: c.limit,
            offset: c.offset,
            desc: c.desc,
            status: c.status ?? "SUCCEEDED",
          },
        },
      };
    case "actorRun.getManyForActor":
      return {
        kind: "call",
        output: "items",
        call: {
          method: "GET",
          path: `/v2/acts/${id(c.userActorId, "userActorId", op, "actor")}/runs`,
          query: { limit: c.limit, offset: c.offset, desc: c.desc, status: c.status },
        },
      };
    case "actorRun.abort":
      return {
        kind: "call",
        output: "object",
        call: {
          method: "POST",
          path: `/v2/actor-runs/${id(c.abortRunId, "abortRunId", op, "run")}/abort`,
          query: c.gracefully ? { gracefully: true } : undefined,
        },
      };
    case "dataset.getItems":
      return {
        kind: "call",
        output: "list",
        call: {
          method: "GET",
          path: `/v2/datasets/${id(c.datasetId, "datasetId", op)}/items`,
          query: {
            offset: c.offset,
            limit: c.limit,
            fields: c.options.fields ? names(c.options.fields) : undefined,
            omit: c.options.omit ? names(c.options.omit) : undefined,
          },
          timeoutMs: DATASET_TIMEOUT_MS,
        },
      };
    case "keyValueStore.getRecord": {
      const storeId = need(c.storeId, "storeId", op).trim();
      const recordKey = need(c.recordKey, "recordKey", op).trim();
      return {
        kind: "record",
        storeId,
        recordKey,
        call: {
          method: "GET",
          path: `/v2/key-value-stores/${segment(storeId, "storeId")}/records/${segment(recordKey, "recordKey")}`,
        },
      };
    }
    default:
      throw new Error(`Apify does not know the operation "${op}"`);
  }
}
