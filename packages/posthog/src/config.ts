// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the PostHog API. Field names are the names of the API
// parameters, for example `distinct_id` and `date_marker`.

export const RESOURCES = [
  "event",
  "person",
  "featureFlag",
  "cohort",
  "insight",
  "dashboard",
  "annotation",
  "action",
  "query",
  "experiment",
  "survey",
  "sessionRecording",
  "group",
] as const;
export type Resource = (typeof RESOURCES)[number];

const CRUD = ["create", "get", "getAll", "update", "delete"] as const;

export const OPERATIONS_OF = {
  event: ["capture", "batch", "identify", "alias", "groupIdentify", "get", "getAll"],
  person: ["get", "getAll", "update", "updateProperty", "deleteProperty", "split", "bulkDelete"],
  featureFlag: [...CRUD, "evaluate"],
  cohort: [...CRUD, "getPersons", "addPersons", "removePerson"],
  insight: CRUD,
  dashboard: CRUD,
  annotation: CRUD,
  action: CRUD,
  query: ["run", "get", "cancel"],
  experiment: [
    ...CRUD,
    "launch",
    "pause",
    "resume",
    "end",
    "archive",
    "duplicate",
    "reset",
    "shipVariant",
  ],
  survey: [...CRUD, "launch", "stop", "getResponses", "getStats"],
  sessionRecording: ["get", "getAll", "update", "delete", "getConsoleLogs"],
  group: ["create", "getAll", "find", "updateProperty", "deleteProperty", "getRelated", "getTypes"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

/** Operations that read or change one item by its ID. */
export const ID_OPERATIONS = {
  event: ["get"],
  person: ["get", "update", "updateProperty", "deleteProperty", "split"],
  featureFlag: ["get", "update", "delete"],
  cohort: ["get", "update", "delete", "getPersons", "addPersons", "removePerson"],
  insight: ["get", "update", "delete"],
  dashboard: ["get", "update", "delete"],
  annotation: ["get", "update", "delete"],
  action: ["get", "update", "delete"],
  query: ["get", "cancel"],
  experiment: [
    "get",
    "update",
    "delete",
    "launch",
    "pause",
    "resume",
    "end",
    "archive",
    "duplicate",
    "reset",
    "shipVariant",
  ],
  survey: ["get", "update", "delete", "launch", "stop", "getResponses", "getStats"],
  sessionRecording: ["get", "update", "delete", "getConsoleLogs"],
} as const satisfies Operations;

/** Operations that list items. */
export const LIST_OPERATIONS = {
  event: ["getAll"],
  person: ["getAll"],
  featureFlag: ["getAll"],
  cohort: ["getAll", "getPersons"],
  insight: ["getAll"],
  dashboard: ["getAll"],
  annotation: ["getAll"],
  action: ["getAll"],
  experiment: ["getAll"],
  survey: ["getAll", "getResponses"],
  sessionRecording: ["getAll", "getConsoleLogs"],
  group: ["getAll", "getRelated", "getTypes"],
} as const satisfies Operations;

const WRITE = ["create", "update"] as const;

export const CONCLUSIONS = ["won", "lost", "inconclusive", "stopped_early", "invalid"] as const;
export const REFRESH_MODES = [
  "blocking",
  "async",
  "lazy_async",
  "force_blocking",
  "force_async",
  "force_cache",
  "async_except_on_cache_miss",
  "lazy_async_except_on_cache_miss",
] as const;

const text = (title: string, description?: string) =>
  z
    .string()
    .optional()
    .meta({ title, ...(description ? { description } : {}) });

export const posthogConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("event")
      .meta({
        labels: {
          event: "Event",
          person: "Person",
          featureFlag: "Feature Flag",
          cohort: "Cohort",
          insight: "Insight",
          dashboard: "Dashboard",
          annotation: "Annotation",
          action: "Action",
          query: "Query",
          experiment: "Experiment",
          survey: "Survey",
          sessionRecording: "Session Recording",
          group: "Group",
        },
        hints: {
          event: "Capture events, identify users, and read stored events",
          person: "Read and change the people that PostHog tracks",
          featureFlag: "Manage feature flags and evaluate them for a user",
          cohort: "Groups of people, by rules or by a fixed list",
          insight: "Saved analytics queries",
          dashboard: "Collections of insights",
          annotation: "Notes on the time line of your charts",
          action: "Named groups of events",
          query: "Run a HogQL query, or read or cancel a running query",
          experiment: "A/B tests on feature flags",
          survey: "Surveys and their responses",
          sessionRecording: "Recordings of what people did in your app",
          group: "Companies, organizations, and other groups of people",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("capture")
      .meta({
        labels: {
          capture: "Capture",
          batch: "Capture Many (Batch)",
          identify: "Identify",
          alias: "Create Alias",
          groupIdentify: "Identify Group",
          get: "Get",
          getAll: "Get Many",
          create: "Create",
          update: "Update",
          delete: "Delete",
          updateProperty: "Update Property",
          deleteProperty: "Delete Property",
          split: "Split",
          bulkDelete: "Delete Many",
          evaluate: "Evaluate Flags",
          getPersons: "Get Persons",
          addPersons: "Add Persons",
          removePerson: "Remove Person",
          run: "Run",
          cancel: "Cancel",
          launch: "Launch",
          pause: "Pause",
          resume: "Resume",
          end: "End",
          archive: "Archive",
          duplicate: "Duplicate",
          reset: "Reset",
          shipVariant: "Ship Variant",
          stop: "Stop",
          getResponses: "Get Responses",
          getStats: "Get Stats",
          getConsoleLogs: "Get Console Logs",
          find: "Find",
          getRelated: "Get Related",
          getTypes: "Get Types",
        },
        hints: {
          capture: "Send one event. Needs the project API key",
          batch: "Send many events in one call. Needs the project API key",
          identify: "Link a user to person properties. Needs the project API key",
          alias: "Link a second distinct ID to a person. Needs the project API key",
          groupIdentify: "Set the properties of a group. Needs the project API key",
          evaluate: "Get the flags of one user. Needs the project API key",
          delete: "Delete an item. PostHog marks most items as deleted",
          bulkDelete: "Delete many persons. You cannot undo this",
          split: "Split a person into one person for each distinct ID",
          run: "Run a HogQL query, or another query kind",
          shipVariant: "End the experiment and give one variant to everyone",
        },
      }),

    id: z
      .string()
      .optional()
      .meta({
        ...on(ID_OPERATIONS),
        title: "ID",
        description:
          "The ID of the item. For an insight it is the number ID. For a query it is the query ID. For a session recording it is the recording ID",
        requiredWhenShown: true,
      }),

    // event
    event: text("Event", 'The name of the event, such as "button_clicked"').meta({
      requiredWhen: { resource: ["event"], operation: ["capture"] },
    }),
    distinct_id: text("Distinct ID", "The ID of the user, in your app").meta({
      ...on({
        event: ["capture", "identify", "alias", "groupIdentify"],
        featureFlag: ["evaluate"],
      }),
      requiredWhenShown: true,
    }),
    properties: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["event"], operation: ["capture"] },
          { resource: ["person"], operation: ["update"] },
        ],
        title: "Properties",
        ui: "code",
        description: "A JSON object",
        requiredWhen: { resource: ["person"] },
      }),
    timestamp: text("Timestamp", "An ISO 8601 date and time. Empty: the time of the call").meta(
      on({ event: ["capture"] }),
    ),
    uuid: text("UUID", "A unique ID of the event. PostHog uses it to find duplicates").meta(
      on({ event: ["capture"] }),
    ),
    batch: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["batch"] }),
        title: "Batch",
        ui: "code",
        description:
          'A JSON array of events. Each event has "event", "distinct_id", and optional "properties" and "timestamp"',
        requiredWhenShown: true,
      }),
    alias: text("Alias", "The new distinct ID that points to the person").meta({
      ...on({ event: ["alias"] }),
      requiredWhenShown: true,
    }),
    set: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["identify"] }),
        title: "$set",
        ui: "code",
        description: "A JSON object of person properties to set",
      }),
    set_once: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["identify"] }),
        title: "$set_once",
        ui: "code",
        description: "A JSON object of person properties to set only if they have no value",
      }),
    anon_distinct_id: text(
      "$anon_distinct_id",
      "The anonymous ID to merge into the distinct ID",
    ).meta(on({ event: ["identify"] })),
    group_type: text("Group Type", 'The type of the group, such as "company"').meta({
      ...on({ event: ["groupIdentify"] }),
      requiredWhenShown: true,
    }),
    group_set: z
      .string()
      .optional()
      .meta({
        ...on({ event: ["groupIdentify"] }),
        title: "$group_set",
        ui: "code",
        description: "A JSON object of group properties",
      }),

    // feature flag evaluation
    groups: z
      .string()
      .optional()
      .meta({
        ...on({ featureFlag: ["evaluate"] }),
        title: "Groups",
        ui: "code",
        description: 'A JSON object, such as {"company": "acme"}',
      }),
    person_properties: z
      .string()
      .optional()
      .meta({
        ...on({ featureFlag: ["evaluate"] }),
        title: "Person Properties",
        ui: "code",
        description: "A JSON object of person properties for the flag rules",
      }),
    flag_keys_to_evaluate: text("Flag Keys to Evaluate", "Comma separated. Empty: all flags").meta(
      on({ featureFlag: ["evaluate"] }),
    ),

    // keys
    key: text("Key", "The key of a feature flag, or the name of a property").meta({
      showWhen: [
        { resource: ["featureFlag"], operation: [...WRITE] },
        { resource: ["person", "group"], operation: ["updateProperty", "deleteProperty"] },
      ],
      requiredWhen: { resource: ["person", "group"] },
    }),
    value: z
      .string()
      .optional()
      .meta({
        ...on({ person: ["updateProperty"], group: ["updateProperty"] }),
        title: "Value",
        description: "A JSON value, such as 5 or true. Other text is a text value",
        requiredWhenShown: true,
      }),

    // person
    ids: text("IDs", "Comma separated person UUIDs. Up to 100").meta(
      on({ person: ["bulkDelete"] }),
    ),
    distinct_ids: text("Distinct IDs", "Comma separated. Up to 100").meta(
      on({ person: ["bulkDelete"] }),
    ),
    delete_events: z
      .boolean()
      .optional()
      .meta({ ...on({ person: ["bulkDelete"] }), title: "Delete Events" }),
    delete_recordings: z
      .boolean()
      .optional()
      .meta({ ...on({ person: ["bulkDelete"] }), title: "Delete Recordings" }),
    keep_person: z
      .boolean()
      .optional()
      .meta({ ...on({ person: ["bulkDelete"] }), title: "Keep Person" }),
    main_distinct_id: text("Main Distinct ID", "This distinct ID stays with the first person").meta(
      on({ person: ["split"] }),
    ),
    distinct_ids_to_split: text("Distinct IDs to Split", "Comma separated. Empty: all").meta(
      on({ person: ["split"] }),
    ),

    // cohort
    person_ids: text("Person UUIDs", "Comma separated").meta({
      ...on({ cohort: ["addPersons"] }),
      requiredWhenShown: true,
    }),
    person_id: text("Person UUID").meta({
      ...on({ cohort: ["removePerson"] }),
      requiredWhenShown: true,
    }),

    // create and update
    name: text("Name").meta({
      showWhen: [
        {
          resource: [
            "featureFlag",
            "cohort",
            "insight",
            "dashboard",
            "action",
            "experiment",
            "survey",
          ],
          operation: [...WRITE],
        },
        { resource: ["experiment"], operation: ["duplicate"] },
        { resource: ["query"], operation: ["run"] },
      ],
    }),
    description: text("Description").meta(
      on({
        cohort: [...WRITE],
        insight: [...WRITE],
        dashboard: [...WRITE],
        action: [...WRITE],
        experiment: [...WRITE],
        survey: [...WRITE],
      }),
    ),
    active: z
      .boolean()
      .optional()
      .meta({ ...on({ featureFlag: [...WRITE] }), title: "Active" }),
    tags: text("Tags", "Comma separated").meta(
      on({
        featureFlag: [...WRITE],
        insight: [...WRITE],
        dashboard: [...WRITE],
        action: [...WRITE],
        experiment: [...WRITE],
      }),
    ),
    filters: z
      .string()
      .optional()
      .meta({
        ...on({ featureFlag: [...WRITE], cohort: [...WRITE], experiment: [...WRITE] }),
        title: "Filters",
        ui: "code",
        description: "A JSON object. The rollout rules of a flag, or the rules of a cohort",
      }),
    query: z
      .string()
      .optional()
      .meta({
        ...on({ insight: [...WRITE], cohort: [...WRITE], query: ["run"] }),
        title: "Query",
        ui: "code",
        description: 'A JSON object with a "kind", such as {"kind": "HogQLQuery", "query": "…"}',
      }),
    hogql: z
      .string()
      .optional()
      .meta({
        ...on({ query: ["run"] }),
        title: "HogQL",
        ui: "code",
        description:
          "A HogQL query, such as SELECT event, count() FROM events GROUP BY event. Empty: use Query",
      }),
    content: text("Content", "The text of the note").meta(on({ annotation: [...WRITE] })),
    date_marker: text("Date Marker", "An ISO 8601 date and time").meta(
      on({ annotation: [...WRITE] }),
    ),
    scope: text("Scope", "project, organization, dashboard_item, or dashboard").meta(
      on({ annotation: [...WRITE] }),
    ),
    type: text(
      "Type",
      "A survey: popover, widget, external_survey, or api. An experiment: product or web",
    ).meta(on({ survey: [...WRITE], experiment: [...WRITE] })),
    questions: z
      .string()
      .optional()
      .meta({
        ...on({ survey: [...WRITE] }),
        title: "Questions",
        ui: "code",
        description: "A JSON array of questions",
      }),
    feature_flag_key: text("Feature Flag Key").meta(on({ experiment: [...WRITE] })),
    body: z
      .string()
      .optional()
      .meta({
        showWhen: [
          {
            resource: [
              "featureFlag",
              "cohort",
              "insight",
              "dashboard",
              "annotation",
              "action",
              "experiment",
              "survey",
              "sessionRecording",
            ],
            operation: [...WRITE],
          },
          { resource: ["experiment"], operation: ["duplicate", "end", "shipVariant"] },
          { resource: ["query"], operation: ["run"] },
          { resource: ["group"], operation: ["create"] },
        ],
        title: "Additional Body",
        ui: "code",
        description:
          "A JSON object with more API fields. The fields above replace the same fields here",
      }),

    // query
    refresh: z
      .enum(REFRESH_MODES)
      .optional()
      .meta({ ...on({ query: ["run"] }), title: "Refresh" }),
    client_query_id: text("Client Query ID", "An ID to find the query again").meta(
      on({ query: ["run"] }),
    ),
    async: z
      .boolean()
      .optional()
      .meta({
        ...on({ query: ["run"] }),
        title: "Async",
        description: "Whether PostHog runs the query in the background. Read it with Get",
      }),

    // experiment
    conclusion: z
      .enum(CONCLUSIONS)
      .optional()
      .meta({ ...on({ experiment: ["end", "shipVariant"] }), title: "Conclusion" }),
    conclusion_comment: text("Conclusion Comment").meta(on({ experiment: ["end", "shipVariant"] })),
    variant_key: text("Variant Key", "The variant that everyone gets").meta({
      ...on({ experiment: ["shipVariant"] }),
      requiredWhenShown: true,
    }),
    release_to_everyone: z
      .boolean()
      .optional()
      .meta({ ...on({ experiment: ["shipVariant"] }), title: "Release to Everyone" }),
    disable_feature_flag: z
      .boolean()
      .optional()
      .meta({ ...on({ experiment: ["archive"] }), title: "Disable Feature Flag" }),

    // group
    group_type_index: z
      .number()
      .int()
      .min(0)
      .max(4)
      .optional()
      .meta({
        ...on({
          group: ["create", "getAll", "find", "updateProperty", "deleteProperty", "getRelated"],
        }),
        title: "Group Type Index",
        description: "The index of the group type, from 0 to 4. Get Types shows the indexes",
        requiredWhenShown: true,
      }),
    group_key: text("Group Key", "The key of the group, such as a company ID").meta({
      ...on({ group: ["create", "find", "updateProperty", "deleteProperty", "getRelated"] }),
      requiredWhenShown: true,
    }),
    group_properties: z
      .string()
      .optional()
      .meta({
        ...on({ group: ["create"], featureFlag: ["evaluate"] }),
        title: "Group Properties",
        ui: "code",
        description: "A JSON object",
      }),

    // lists
    queryFilters: z
      .object({
        search: z.string().meta({ description: "Text to search for" }),
        group_key: z.string(),
        distinct_id: z.string(),
        event: z.string().meta({ description: "Only events with this name" }),
        after: z.string().meta({ description: "A date and time. Only later items" }),
        before: z.string().meta({ description: "A date and time. Only earlier items" }),
        properties: z.string().meta({ description: "A JSON array of property filters" }),
        email: z.string(),
        person_id: z.string(),
        include_person: z.boolean(),
        active: z.boolean(),
        archived: z.boolean(),
        key: z.string(),
        tags: z.string().meta({ description: "A JSON array of tags, or one tag" }),
        type: z.string(),
        status: z.string(),
        order: z.string(),
        ordering: z.string().meta({ description: "A field name. A leading - gives descending" }),
        created_by: z.string().meta({ description: "A user ID" }),
        created_by_id: z.string().meta({ description: "A user ID" }),
        favorited: z.boolean(),
        saved: z.boolean(),
        pinned: z.boolean(),
        short_id: z.string(),
        level: z.string().meta({ description: "A log level, such as error" }),
        since: z.string(),
        until: z.string(),
        question_id: z.string(),
        score_gte: z.number(),
        score_lte: z.number(),
        exclude_archived: z.boolean(),
        date_from: z.string(),
        date_to: z.string(),
        include_per_question_stats: z.boolean(),
      })
      .partial()
      .default({})
      .meta({
        showWhen: [
          {
            resource: [...RESOURCES],
            operation: ["get", "getAll", "getResponses", "getStats", "getConsoleLogs"],
          },
        ],
        title: "Filters",
        description: "Query parameters of the call. Each list uses only the ones it knows",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({ ...on(LIST_OPERATIONS) }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: Object.entries(LIST_OPERATIONS).map(([resource, operation]) => ({
          resource: [resource],
          operation: [...operation],
          returnAll: [false],
        })),
      }),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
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

export type PosthogConfig = z.output<typeof posthogConfig>;
