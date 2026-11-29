// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";
import type { Body, RequestPlan } from "./request";

export const DATAFORSEO_CREDENTIAL = "dataforseo.api";

export const BASE_URL = "https://api.dataforseo.com/v3";

/** DataForSEO status codes inside the answer. */
const TASK_CREATED = 20100;
/** "Task in queue" and "task handed to the worker": the result is not ready. */
const NOT_READY = [40601, 40602, TASK_CREATED];

/** A task is checked every 2 seconds, for up to 5 minutes. */
const POLL_INTERVAL_MS = 2_000;
const MAX_POLLS = 150;

export type DataForSeoAccess = { login: string; password: string };
export type CallOptions = {
  signal: AbortSignal;
  timeoutMs: number;
  /** The time between two checks of a task. Tests set it to 0. */
  pollIntervalMs?: number;
  maxPolls?: number;
};

export type Call = {
  method: "GET" | "POST";
  /** The path after `/v3`, for example `/serp/google/organic/live/regular`. */
  path: string;
  body?: Body[];
};

export class DataForSeoError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "DataForSeoError";
  }
}

/** The login and the password of a credential. */
export function dataForSeoAccess(
  credential: Pick<ResolvedCredential, "type" | "data"> | null,
): DataForSeoAccess {
  if (!credential || credential.type !== DATAFORSEO_CREDENTIAL) {
    throw new Error("The node needs a DataForSEO credential");
  }
  const { login, password } = credential.data;
  if (typeof login !== "string" || login.trim() === "") {
    throw new Error('The credential has no "login"');
  }
  if (typeof password !== "string" || password === "") {
    throw new Error('The credential has no "password"');
  }
  return { login: login.trim(), password };
}

export const basicAuth = (access: DataForSeoAccess): string =>
  `Basic ${Buffer.from(`${access.login}:${access.password}`).toString("base64")}`;

const HINTS: Record<number, string> = {
  401: "DataForSEO did not accept the login and the password. Use the API password, not the account password",
  402: "The DataForSEO balance is too low",
  403: "The credential cannot use this API",
  429: "DataForSEO limits the requests. Try again later",
};

type Answer = {
  status_code?: number;
  status_message?: string;
  tasks?: { id?: string; status_code?: number; status_message?: string }[];
};

const isAnswer = (value: unknown): value is Answer => typeof value === "object" && value !== null;

/** The error for an answer with an error status. The text never has the password. */
export function dataForSeoErrorOf(label: string, status: number, answer: unknown) {
  const parts = [`DataForSEO ${label} failed (${status})`];
  if (isAnswer(answer) && typeof answer.status_message === "string" && answer.status_message) {
    parts.push(answer.status_message);
  }
  const hint = HINTS[status];
  if (hint) parts.push(hint);
  return new DataForSeoError(parts.join(". "), status);
}

/** One call. DataForSEO answers with a JSON object. */
export async function callDataForSeo(
  access: DataForSeoAccess,
  call: Call,
  options: CallOptions,
): Promise<unknown> {
  const response = await fetch(`${BASE_URL}${call.path}`, {
    method: call.method,
    headers: {
      authorization: basicAuth(access),
      accept: "application/json",
      ...(call.body ? { "content-type": "application/json" } : {}),
    },
    body: call.body ? JSON.stringify(call.body) : undefined,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const label = `${call.method} ${call.path.split("/").slice(1, 3).join("/")}`;
    throw dataForSeoErrorOf(label, response.status, answer);
  }
  return answer ?? {};
}

const taskOf = (answer: unknown) => (isAnswer(answer) ? answer.tasks?.[0] : undefined);

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason instanceof Error ? signal.reason : new Error("The run was stopped"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Asks again until the task is ready: its status is not "in queue" or "created". Returns the last
 * answer, also when the task is not ready after the last check.
 */
async function waitForTask(
  access: DataForSeoAccess,
  ask: () => Call,
  options: CallOptions,
): Promise<unknown> {
  const interval = options.pollIntervalMs ?? POLL_INTERVAL_MS;
  const polls = options.maxPolls ?? MAX_POLLS;
  let answer: unknown = {};
  for (let index = 0; index < polls; index++) {
    await sleep(interval, options.signal);
    answer = await callDataForSeo(access, ask(), options);
    const status = taskOf(answer)?.status_code;
    if (status === undefined || !NOT_READY.includes(status)) return answer;
  }
  return answer;
}

/**
 * Runs the calls of a request plan and gives the last answer of DataForSEO.
 *
 * - `live`: one POST.
 * - `task`: POST the task. When the task is created, GET the result with the task ID until it is ready.
 * - `crawl`: POST the crawl task. When it is created, POST the query with the task ID until it is ready.
 */
export async function runRequest(
  access: DataForSeoAccess,
  plan: RequestPlan,
  options: CallOptions,
): Promise<unknown> {
  if (plan.mode === "crawl" && plan.crawl) {
    const created = await callDataForSeo(
      access,
      { method: "POST", path: plan.crawl.path, body: plan.crawl.body },
      options,
    );
    const task = taskOf(created);
    if (task?.status_code !== TASK_CREATED || !task.id) return created;
    const body = plan.body.map((item, index) => (index === 0 ? { ...item, id: task.id } : item));
    return await waitForTask(access, () => ({ method: "POST", path: plan.path, body }), options);
  }
  const first = await callDataForSeo(
    access,
    { method: "POST", path: plan.path, body: plan.body },
    options,
  );
  if (plan.mode !== "task" || !plan.get) return first;
  const task = taskOf(first);
  if (task?.status_code !== TASK_CREATED || !task.id) return first;
  const getPath = `${plan.get}${task.id}`;
  return await waitForTask(access, () => ({ method: "GET", path: getPath }), options);
}
