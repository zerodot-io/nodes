// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";
import { ACTOR_URL_PATTERN, loadField, RUN_URL_PATTERN, TASK_URL_PATTERN } from "./loaders";

// Resource and operation names follow the Apify API.

export const AUTHENTICATIONS = ["apifyApi", "apifyOAuth2Api"] as const;
export const AUTHENTICATION_LABELS = { apifyApi: "API Key", apifyOAuth2Api: "OAuth2" };

export const RESOURCES = ["actor", "actorRun", "actorTask", "dataset", "keyValueStore"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  actor: ["run", "runAndGetDataset", "sendServerActorRequest", "webFetch", "getLastRun"],
  actorRun: ["get", "getMany", "getManyForActor", "abort"],
  actorTask: ["run", "runAndGetDataset"],
  dataset: ["getItems"],
  keyValueStore: ["getRecord"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const ACTOR_SOURCES = ["recentlyUsed", "store"] as const;
export const ACTOR_SOURCE_LABELS = {
  recentlyUsed: "Recently Used Actors",
  store: "Apify Store Actors",
};

export const RUN_STATUSES = [
  "ABORTED",
  "ABORTING",
  "FAILED",
  "READY",
  "RUNNING",
  "SUCCEEDED",
  "TIMED-OUT",
  "TIMING-OUT",
] as const;
export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export const WEB_FETCH_FORMATS = ["html", "links", "markdown", "raw", "text"] as const;
export const MEMORY_OPTIONS = [
  "128",
  "256",
  "512",
  "1024",
  "2048",
  "4096",
  "8192",
  "16384",
  "32768",
] as const;

const MEMORY_LABELS: Record<(typeof MEMORY_OPTIONS)[number], string> = {
  "128": "128 MB",
  "256": "256 MB",
  "512": "512 MB",
  "1024": "1024 MB (1 GB)",
  "2048": "2048 MB (2 GB)",
  "4096": "4096 MB (4 GB)",
  "8192": "8192 MB (8 GB)",
  "16384": "16384 MB (16 GB)",
  "32768": "32768 MB (32 GB)",
};

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

const runsActor = on({ actor: ["run", "runAndGetDataset"] });
const startsRun = on({
  actor: ["run", "runAndGetDataset"],
  actorTask: ["run", "runAndGetDataset"],
});
const waits = on({ actor: ["run"], actorTask: ["run"] });
const serverRequest = { resource: ["actor"], operation: ["sendServerActorRequest"] };
const pagesRuns = on({ actorRun: ["getMany", "getManyForActor"] });
const pages = on({ actorRun: ["getMany", "getManyForActor"], dataset: ["getItems"] });

const RUN_STATUS_LABELS = Object.fromEntries(RUN_STATUSES.map((status) => [status, status]));

export const apifyConfig = z
  .object({
    authentication: z
      .enum(AUTHENTICATIONS)
      .default("apifyApi")
      .meta({
        title: "Authentication",
        description: "Choose which authentication method to use",
        labels: AUTHENTICATION_LABELS,
        hints: {
          apifyApi: "Use an API token from Apify Console",
          apifyOAuth2Api: "Sign in with an Apify account",
        },
      }),
    resource: z
      .enum(RESOURCES)
      .default("actor")
      .meta({
        labels: {
          actor: "Actor",
          actorRun: "Actor Run",
          actorTask: "Actor Task",
          dataset: "Dataset",
          keyValueStore: "Key-Value Store",
        },
        hints: {
          actor: "Run an Actor, call a Server Actor, or fetch a web page",
          actorRun: "Get or abort the runs of Actors",
          actorTask: "Run a saved task of an Actor",
          dataset: "Get the items of a dataset",
          keyValueStore: "Get a record of a key-value store",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("run")
      .meta({
        labels: {
          run: "Run",
          runAndGetDataset: "Run and Get Dataset",
          sendServerActorRequest: "Send Server Actor Request",
          webFetch: "Web Fetch",
          getLastRun: "Get Last Run",
          get: "Get",
          getMany: "Get Many",
          getManyForActor: "Get Many for Actor",
          abort: "Abort",
          getItems: "Get Items",
          getRecord: "Get Record",
        },
        hints: {
          run: "Run an Actor or a task, and get the run",
          runAndGetDataset:
            "Run an Actor or a task, wait for it to finish, and get the dataset items",
          sendServerActorRequest:
            "Send one HTTP request to a Server Actor, without a run. The request can cost money",
          webFetch: "Get the content of one URL as markdown, HTML, text, links, or raw",
          getLastRun: "Get the most recent run of an Actor",
          get: "Get one run by its ID",
          getMany: "Get the runs of the account",
          getManyForActor: "Get the runs of one Actor",
          abort: "Abort a run that is running",
          getItems: "Get items from a dataset",
          getRecord: "Get the value stored under a key",
        },
      }),

    // actors
    actorSource: z
      .enum(ACTOR_SOURCES)
      .default("recentlyUsed")
      .meta({
        showWhen: [
          { resource: ["actor"], operation: ["run", "runAndGetDataset", "sendServerActorRequest"] },
        ],
        title: "Actor Source",
        description: "Choose whether to pick from your recently used Actors or from Apify Store",
        labels: ACTOR_SOURCE_LABELS,
      }),
    actorId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["actor"], operation: ["run", "runAndGetDataset", "sendServerActorRequest"] },
        ],
        title: "Actor",
        description:
          'The ID of the Actor, as "username~actor-name" (for example "apify~web-scraper") or a plain Actor ID. A URL from Apify Console works too. Find Actors at https://apify.com/store',
        placeholder: "janedoe~my-actor",
        ...loadField({
          loadOptions: "actors",
          dependsOn: ["actorSource"],
          searchable: true,
          urlPattern: ACTOR_URL_PATTERN,
        }),
        requiredWhenShown: true,
      }),
    userActorId: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["actor"], operation: ["getLastRun"] },
          { resource: ["actorRun"], operation: ["getManyForActor"] },
        ],
        title: "Actor",
        description:
          'The ID of the Actor, as "username~actor-name" or a plain Actor ID. A URL from Apify Console works too',
        placeholder: "janedoe~my-actor",
        ...loadField({
          loadOptions: "userActors",
          searchable: true,
          urlPattern: ACTOR_URL_PATTERN,
        }),
        requiredWhenShown: true,
      }),
    actorTaskId: z
      .string()
      .optional()
      .meta({
        ...on({ actorTask: ["run", "runAndGetDataset"] }),
        title: "Actor Task",
        description:
          'The ID of the task, as "username~task-name" or a plain task ID. A URL from Apify Console works too. Manage tasks at https://console.apify.com',
        placeholder: "janedoe~my-task",
        ...loadField({ loadOptions: "actorTasks", searchable: true, urlPattern: TASK_URL_PATTERN }),
        requiredWhenShown: true,
      }),
    useCustomBody: z
      .boolean()
      .default(false)
      .meta({
        ...on({ actorTask: ["run", "runAndGetDataset"] }),
        description: "Replace the saved input of the task with the JSON below",
      }),
    customBody: z
      .string()
      .default("{}")
      .meta({
        showWhen: [
          ...runsActor.showWhen,
          {
            resource: ["actorTask"],
            operation: ["run", "runAndGetDataset"],
            useCustomBody: [true],
          },
        ],
        title: "Input JSON",
        ui: "code",
        description:
          'The input of the Actor, as a JSON object. The fields depend on the Actor. A web scraper often has "startUrls" (a list of {"url": "..."}), "maxCrawlPages", and "proxyConfiguration". A field that you leave out uses the default of the input schema of the Actor. For a task, this input replaces the fields of the saved input',
      }),
    waitForFinish: z
      .boolean()
      .default(true)
      .meta({
        ...waits,
        description:
          "Wait until the run is over (it can succeed or fail) before the next node starts. Off: get the run right after it starts",
      }),
    timeout: z
      .number()
      .int()
      .min(0)
      .optional()
      .meta({
        ...startsRun,
        description:
          "The time limit of the run, in seconds. Empty: the run uses the time limit of the Actor or the task",
      }),
    memory: z
      .enum(MEMORY_OPTIONS)
      .default("1024")
      .meta({
        ...startsRun,
        description: "The memory limit of the run, in megabytes",
        labels: MEMORY_LABELS,
      }),
    maxTotalChargeUsd: z
      .number()
      .min(0)
      .optional()
      .meta({
        ...startsRun,
        title: "Maximum Cost per Run (USD)",
        description:
          "The most that the run may cost, in USD. It works for Actors with pay-per-event or pay-per-result prices. The run aborts at the limit. Empty or 0: no limit",
      }),
    build: z
      .string()
      .optional()
      .meta({
        ...startsRun,
        title: "Build Tag",
        description:
          "The build tag of the Actor to run, such as latest. Empty: the default build of the Actor or the task",
      }),

    // Server Actor request
    endpointMethod: z
      .enum(HTTP_METHODS)
      .default("GET")
      .meta({
        showWhen: serverRequest,
        title: "Method",
        labels: Object.fromEntries(HTTP_METHODS.map((method) => [method, method])),
      }),
    endpointPath: z.string().default("/").meta({
      showWhen: serverRequest,
      title: "Path",
      description: "The path on the server of the Actor. It starts with /",
      placeholder: "/search",
    }),
    endpointQuery: z.string().default("{}").meta({
      showWhen: serverRequest,
      title: "Query Parameters",
      ui: "code",
      description: 'The query parameters as a JSON object, such as {"limit": 10}',
    }),
    endpointBody: z
      .string()
      .default("{}")
      .meta({
        showWhen: { ...serverRequest, endpointMethod: ["POST", "PUT", "PATCH", "DELETE"] },
        title: "Body",
        ui: "code",
        description: "The request body as JSON",
      }),

    // Web Fetch
    url: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["actor"], operation: ["webFetch"] },
        title: "URL",
        description: "The URL to fetch. It must start with http:// or https://",
        placeholder: "https://docs.apify.com/academy/web-scraping-for-beginners",
        requiredWhenShown: true,
      }),
    formats: z
      .array(z.enum(WEB_FETCH_FORMATS))
      .min(1)
      .default(["markdown"])
      .meta({
        showWhen: { resource: ["actor"], operation: ["webFetch"] },
        description: "The formats to return. The answer has only the formats that you select",
        labels: { html: "HTML", links: "Links", markdown: "Markdown", raw: "Raw", text: "Text" },
        hints: {
          html: "Raw HTML. Best for code that reads the page",
          links: "The links of the page, without duplicates. Good for a crawl queue",
          markdown: "Clean markdown. Best for AI agents and LLMs",
          raw: "The original body. It is base64 for binary content",
          text: "Plain text, without formatting",
        },
      }),
    headers: z
      .string()
      .default("{}")
      .meta({
        showWhen: { resource: ["actor"], operation: ["webFetch"] },
        ui: "code",
        description:
          'Headers to send to the URL, as a JSON object, such as {"Accept-Language": "fr-FR"}. {} sends none',
      }),

    // runs
    status: z
      .enum(RUN_STATUSES)
      .optional()
      .meta({
        showWhen: [
          { resource: ["actor"], operation: ["getLastRun"] },
          { resource: ["actorRun"], operation: ["getMany", "getManyForActor"] },
        ],
        description:
          "Get only runs with this status. Empty: the status SUCCEEDED for Get Last Run and Get Many, and all statuses for Get Many for Actor",
        labels: RUN_STATUS_LABELS,
      }),
    runId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["actorRun"], operation: ["get"] },
        title: "Run ID",
        description: "The ID of the run. A URL from Apify Console works too",
        ...loadField({ loadOptions: "runs", urlPattern: RUN_URL_PATTERN }),
        requiredWhenShown: true,
      }),
    abortRunId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["actorRun"], operation: ["abort"] },
        title: "Run ID",
        description: "The ID of the run to abort",
        requiredWhenShown: true,
      }),
    gracefully: z
      .boolean()
      .default(false)
      .meta({
        showWhen: { resource: ["actorRun"], operation: ["abort"] },
        title: "Graceful",
        description:
          "Give the Actor time to finish its current work before it stops. Off: the run stops at once",
      }),
    desc: z
      .boolean()
      .default(true)
      .meta({
        ...pagesRuns,
        title: "Desc",
        description: "Sort the runs by the start time, newest first. Off: the oldest run is first",
      }),

    // datasets
    datasetId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["dataset"], operation: ["getItems"] },
        title: "Dataset ID",
        description: "The ID of the dataset, or username~dataset-name",
        requiredWhenShown: true,
      }),
    options: z
      .object({
        fields: z.string().meta({
          description: "Field names with commas between. Only these fields are in the items",
        }),
        omit: z.string().meta({
          description:
            "Field names with commas between. These fields are not in the items. A field in Fields and in Omit is left out",
        }),
      })
      .partial()
      .default({})
      .meta({
        showWhen: { resource: ["dataset"], operation: ["getItems"] },
        title: "Options",
        ui: "collection",
      }),

    // key-value stores
    storeId: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["keyValueStore"], operation: ["getRecord"] },
        title: "Key-Value Store ID",
        description: "The ID of the key-value store",
        ...loadField({ loadOptions: "keyValueStores" }),
        requiredWhenShown: true,
      }),
    recordKey: z
      .string()
      .optional()
      .meta({
        showWhen: { resource: ["keyValueStore"], operation: ["getRecord"] },
        title: "Key-Value Store Record Key",
        description: "The key of the record",
        placeholder: "RECORD_KEY",
        ...loadField({ loadOptions: "recordKeys", dependsOn: ["storeId"] }),
        requiredWhenShown: true,
      }),

    // paging
    offset: z
      .number()
      .int()
      .min(0)
      .default(0)
      .meta({
        ...pages,
        description: "The number of items to skip at the start",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .default(50)
      .meta({
        ...pages,
        description: "The most items to return",
      }),
  })
  .superRefine((config, context) => {
    const operations: readonly string[] = OPERATIONS_OF[config.resource];
    if (!operations.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}"`,
      });
    }
  });

export type ApifyConfig = z.output<typeof apifyConfig>;
