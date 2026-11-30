// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, toBinary } from "@zerodot/node-sdk";
import {
  ACTOR_HOST_SUFFIX,
  APIFY_API_CREDENTIAL,
  APIFY_CONSOLE_URL,
  APIFY_OAUTH2_CREDENTIAL,
  type ApifyAccess,
  ApifyError,
  apifyAccess,
  apifyErrorOf,
  type CallOptions,
  callApify,
  DATASET_TIMEOUT_MS,
  dataOf,
  decodeBody,
  errorFromBody,
  pollRun,
  SERVER_ACTOR_TIMEOUT_MS,
  segment,
  sendApify,
} from "./api";
import { apifyConfig } from "./config";
import { APIFY_ICON } from "./icon";
import {
  listActors,
  listActorTasks,
  listKeyValueStores,
  listRecordKeys,
  listRuns,
  listUserActors,
} from "./loaders";
import { buildRequest, type Plan } from "./request";

const CHARGED = "The request may still have been charged.";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The build number of the build that a run uses: the build of the tag, or the default build. */
async function buildNumberOf(
  access: ApifyAccess,
  actorId: string,
  buildTag: string | undefined,
  options: CallOptions,
): Promise<string | undefined> {
  const path = `/v2/acts/${segment(actorId, "actorId")}`;
  const actor = dataOf(await callApify(access, { method: "GET", path }, options));
  if (Object.keys(actor).length === 0) throw new ApifyError(`Actor ${actorId} was not found`);

  if (buildTag) {
    const tagged = isObject(actor.taggedBuilds) ? actor.taggedBuilds[buildTag] : undefined;
    const buildId = isObject(tagged) ? tagged.buildId : undefined;
    if (typeof buildId !== "string" || buildId === "") {
      throw new ApifyError(
        `Build tag '${buildTag}' does not exist for Actor ${String(actor.title ?? actor.name ?? actorId)}`,
      );
    }
    const build = dataOf(
      await callApify(
        access,
        { method: "GET", path: `/v2/actor-builds/${segment(buildId, "buildId")}` },
        options,
      ),
    );
    return typeof build.buildNumber === "string" ? build.buildNumber : undefined;
  }

  try {
    const build = dataOf(
      await callApify(access, { method: "GET", path: `${path}/builds/default` }, options),
    );
    // Apify gives the build number as text, such as "0.0.12". The run call takes it as it is.
    return typeof build.buildNumber === "string" ? build.buildNumber : undefined;
  } catch (error) {
    if (error instanceof ApifyError && error.type === "unknown-build-tag") {
      throw new ApifyError(
        `Actor ${actorId} has no build for its default build tag. Build the Actor in ${APIFY_CONSOLE_URL}/actors/${actorId}/builds, or set Build Tag to an existing build`,
        error.status,
        error.type,
        error.data,
      );
    }
    throw error;
  }
}

/** Starts a run, waits when asked, and gets the dataset items when asked. */
async function startRun(
  access: ApifyAccess,
  plan: Extract<Plan, { kind: "run" }>,
  options: CallOptions & { intervalMs?: number },
): Promise<unknown> {
  // A start can cost money. Try again only after a 429, so no run starts two times.
  const call = { ...plan.call, query: { ...plan.call.query }, retryRateLimitOnly: true };
  if (plan.target === "actor") {
    const build = await buildNumberOf(access, plan.id, plan.buildTag, options);
    if (build) call.query.build = build;
  }
  const started = dataOf(await callApify(access, call, options));
  const runId = started.id;
  if (typeof runId !== "string" || runId === "") {
    throw new ApifyError(
      `Apify did not give the run ID after it started the ${plan.target === "actor" ? "Actor" : "task"}`,
    );
  }
  if (!plan.wait) return started;

  const run = await pollRun(access, runId, options);
  if (!plan.dataset) return run;

  if (typeof run.defaultDatasetId !== "string" || run.defaultDatasetId === "") {
    throw new ApifyError(`Run ${runId} did not create a dataset`);
  }
  if (run.status !== "SUCCEEDED") {
    throw new ApifyError(
      `Run ${runId} did not finish with status SUCCEEDED. Run status: ${String(run.status)}`,
    );
  }
  return await callApify(
    access,
    {
      method: "GET",
      path: `/v2/datasets/${segment(run.defaultDatasetId, "datasetId")}/items`,
      query: { format: "json" },
      timeoutMs: DATASET_TIMEOUT_MS,
    },
    options,
  );
}

/** The origin of the server of an Actor, or null when the Actor has no server interface. */
async function serverOrigin(
  access: ApifyAccess,
  actorId: string,
  options: CallOptions,
): Promise<string | null> {
  const actor = dataOf(
    await callApify(
      access,
      { method: "GET", path: `/v2/acts/${segment(actorId, "actorId")}` },
      options,
    ),
  );
  const standby = isObject(actor.actorStandby) ? actor.actorStandby : {};
  if (standby.isEnabled !== true || typeof actor.standbyUrl !== "string") return null;
  try {
    const url = new URL(actor.standbyUrl);
    // The request has the token. It goes only to a host of Actors.
    return url.protocol === "https:" && url.hostname.endsWith(ACTOR_HOST_SUFFIX)
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

/** A query with a list repeats the name (`a=1&a=2`). An object becomes JSON. */
function appendQuery(url: URL, query: Record<string, unknown>): void {
  const toText = (value: unknown) =>
    typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);
  for (const [name, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      url.searchParams.append(name, toText(item));
    }
  }
}

const TEXT_TYPES =
  /^(text\/|application\/(.+\+)?(json|xml|javascript|ecmascript|x-ndjson|ndjson|x-www-form-urlencoded|yaml|x-yaml|graphql|csv)$)/;

/** Sends one request to a Server Actor. It never tries again, because it can cost money. */
async function sendToServerActor(
  access: ApifyAccess,
  plan: Extract<Plan, { kind: "server" }>,
  options: CallOptions,
): Promise<unknown> {
  const origin = await serverOrigin(access, plan.actorId, options);
  if (!origin) {
    throw new ApifyError(
      "This Actor has no server interface. Use the Run operation to start a run instead",
    );
  }
  const url = new URL(`${origin}${plan.path}`);
  appendQuery(url, plan.query);
  // A path such as //other.host must not move the request, and the token, to another host.
  if (url.origin !== origin) throw new ApifyError(`Invalid path "${plan.path}"`);

  let answer: Awaited<ReturnType<typeof sendApify>>;
  try {
    answer = await sendApify(
      access,
      {
        method: plan.method,
        path: `${url.pathname}${url.search}`,
        origin,
        body: plan.body,
        timeoutMs: SERVER_ACTOR_TIMEOUT_MS,
        noRetry: true,
      },
      options,
    );
  } catch (error) {
    if (!options.signal.aborted && error instanceof Error && /Timeout|Abort/.test(error.name)) {
      throw new ApifyError(
        `The Actor did not answer in time (Apify waits up to 300 s). ${CHARGED}`,
      );
    }
    throw error;
  }

  const body = decodeBody(answer);
  if (answer.status >= 400) {
    const { message, type } = errorFromBody(body);
    const timedOut = answer.status === 504;
    const text = timedOut
      ? `The Actor did not answer in time (Apify waits up to 300 s). ${CHARGED}`
      : `${message ?? `The Actor answered with status ${answer.status}`}. Status ${answer.status}${type ? `, type ${type}` : ""}. ${CHARGED}`;
    throw new ApifyError(text, answer.status, type, body);
  }
  const contentType = answer.contentType.toLowerCase();
  if (contentType && !TEXT_TYPES.test(contentType)) {
    throw new ApifyError(
      `The Actor returned a binary response, which is not supported yet. ${CHARGED} Content type: ${contentType}`,
    );
  }
  return { status: answer.status, contentType: contentType || null, body };
}

/** Gets a record. Text and JSON go in `data`. Other types go in `binary.data`. */
async function getRecord(
  access: ApifyAccess,
  plan: Extract<Plan, { kind: "record" }>,
  options: CallOptions,
): Promise<unknown> {
  const answer = await sendApify(access, plan.call, options);
  if (answer.status >= 400) {
    throw apifyErrorOf("GET key-value-stores", answer.status, decodeBody(answer));
  }
  const base = {
    storeId: plan.storeId,
    recordKey: plan.recordKey,
    contentType: answer.contentType,
  };
  const type = answer.contentType;
  const text = () => new TextDecoder().decode(answer.bytes);
  if (type && !type.startsWith("application/json") && !type.startsWith("text/")) {
    return { ...base, binary: { data: toBinary(answer.bytes, plan.recordKey, type) } };
  }
  if (type.startsWith("application/json")) {
    try {
      return { ...base, data: JSON.parse(text()) };
    } catch {
      return { ...base, data: text() };
    }
  }
  if (type.startsWith("text/")) return { ...base, data: text() };
  // No content type: the bytes as base64.
  return { ...base, data: Buffer.from(answer.bytes).toString("base64") };
}

/** Does the plan and gives the data of the node output. */
export async function executePlan(
  access: ApifyAccess,
  plan: Plan,
  options: CallOptions & { intervalMs?: number },
): Promise<unknown> {
  switch (plan.kind) {
    case "run":
      return await startRun(access, plan, options);
    case "server":
      return await sendToServerActor(access, plan, options);
    case "record":
      return await getRecord(access, plan, options);
    case "call": {
      const answer = await callApify(access, plan.call, options);
      switch (plan.output) {
        case "object":
          return dataOf(answer);
        case "items": {
          const items = dataOf(answer).items;
          return Array.isArray(items) ? items : [];
        }
        case "list":
          return Array.isArray(answer) ? answer : [];
        default:
          return answer;
      }
    }
  }
}

export default defineNode({
  type: "apify.api",
  label: "Apify",
  description: "Run Actors and tasks, and get runs, dataset items, and records with Apify",
  category: "integration",
  app: "Apify",
  // The names of the actions of the Apify node.
  actions: [
    { label: "Run an Actor", config: { resource: "actor", operation: "run" } },
    {
      label: "Run an Actor and get dataset",
      config: { resource: "actor", operation: "runAndGetDataset" },
    },
    {
      label: "Send a Server Actor request",
      config: { resource: "actor", operation: "sendServerActorRequest" },
    },
    { label: "Web Fetch", config: { resource: "actor", operation: "webFetch" } },
    {
      label: "Get last run of an Actor",
      config: { resource: "actor", operation: "getLastRun", status: "SUCCEEDED" },
    },
    { label: "Get an Actor run", config: { resource: "actorRun", operation: "get" } },
    {
      label: "Get many Actor runs",
      config: { resource: "actorRun", operation: "getMany", status: "SUCCEEDED" },
    },
    {
      label: "Get many runs of an Actor",
      config: { resource: "actorRun", operation: "getManyForActor" },
    },
    { label: "Abort an Actor run", config: { resource: "actorRun", operation: "abort" } },
    { label: "Run a task", config: { resource: "actorTask", operation: "run" } },
    {
      label: "Run a task and get dataset",
      config: { resource: "actorTask", operation: "runAndGetDataset" },
    },
    { label: "Get dataset items", config: { resource: "dataset", operation: "getItems" } },
    {
      label: "Get a key-value store record",
      config: { resource: "keyValueStore", operation: "getRecord" },
    },
  ],
  icon: "Globe02Icon",
  iconUrl: APIFY_ICON,
  config: apifyConfig,
  defaultConfig: {
    authentication: "apifyApi",
    resource: "actor",
    operation: "run",
    actorId: "",
    customBody: "{}",
    waitForFinish: true,
    memory: "1024",
    offset: 0,
    limit: 50,
  },
  loadOptions: {
    actors: listActors,
    userActors: listUserActors,
    actorTasks: listActorTasks,
    runs: listRuns,
    keyValueStores: listKeyValueStores,
    recordKeys: listRecordKeys,
  },
  credentialTypes: [APIFY_API_CREDENTIAL, APIFY_OAUTH2_CREDENTIAL],
  // The Authentication field says which credential type the user picks.
  credentialRules: {
    [APIFY_API_CREDENTIAL]: { showWhen: { authentication: ["apifyApi"] } },
    [APIFY_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["apifyOAuth2Api"] } },
  },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${config.operation}: ${String(config.resource ?? "actor")}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = apifyAccess(credential);
    const plan = buildRequest(config);
    return { port: "out", data: await executePlan(access, plan, { signal }) };
  },
});
