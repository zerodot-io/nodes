// SPDX-License-Identifier: AGPL-3.0-only
import type { Call, ListSpec, PosthogAccess } from "./api";
import type { PosthogConfig } from "./config";

export type PosthogRequest = {
  call: Call;
  /** A list: how the pages work. */
  list?: ListSpec;
};

type Keys = Pick<PosthogAccess, "projectId" | "projectApiKey">;
type Body = Record<string, unknown>;

/** Comma separated text as a list. Empty items go away. */
export const listOf = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`PostHog ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, operation: string): string =>
  encodeURIComponent(need(value, "id", operation).trim());

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** A body without the fields that are undefined. */
const compact = (body: Body): Body =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

const isObject = (value: unknown): value is Body =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A JSON value from text, for a field with a JSON type. */
function json(value: string | undefined, name: string, kind: "object" | "array") {
  if (!value?.trim()) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`"${name}" must be JSON`);
  }
  const ok = kind === "array" ? Array.isArray(parsed) : isObject(parsed);
  if (!ok) throw new Error(`"${name}" must be a JSON ${kind}`);
  return parsed;
}

const object = (value: string | undefined, name: string): Body | undefined =>
  json(value, name, "object") as Body | undefined;

/** A value that can be JSON, such as 5 or true. Other text stays text. */
function jsonValue(value: string | undefined): unknown {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

const list = (items: string | undefined): string[] | undefined => {
  const found = listOf(items);
  return found.length > 0 ? found : undefined;
};

/** The URL part of an item type. */
const SEGMENTS = {
  event: "events",
  person: "persons",
  featureFlag: "feature_flags",
  cohort: "cohorts",
  insight: "insights",
  dashboard: "dashboards",
  annotation: "annotations",
  action: "actions",
  experiment: "experiments",
  survey: "surveys",
  sessionRecording: "session_recordings",
} as const;

/** These items cannot be deleted. PostHog gives them the mark "deleted" with a PATCH. */
const SOFT_DELETE = new Set([
  "featureFlag",
  "cohort",
  "insight",
  "dashboard",
  "annotation",
  "action",
  "experiment",
]);

/** The query parameters that each list knows. */
const QUERY_OF: Record<string, readonly string[]> = {
  "event.get": ["include_person"],
  "event.getAll": [
    "after",
    "before",
    "distinct_id",
    "event",
    "person_id",
    "properties",
    "include_person",
  ],
  "person.getAll": ["distinct_id", "email", "properties", "search"],
  "featureFlag.getAll": ["active", "archived", "created_by_id", "key", "search", "tags", "type"],
  "cohort.getAll": ["created_by_id", "search", "type"],
  "insight.getAll": ["created_by", "favorited", "saved", "search", "short_id", "tags", "order"],
  "dashboard.getAll": ["created_by", "pinned", "search", "ordering"],
  "annotation.getAll": ["search"],
  "action.getAll": ["created_by", "search", "tags", "ordering"],
  "experiment.getAll": ["archived", "created_by_id", "event", "search", "status", "tags", "order"],
  "survey.getAll": ["archived", "created_by", "search", "status", "type"],
  "survey.getResponses": [
    "exclude_archived",
    "question_id",
    "score_gte",
    "score_lte",
    "since",
    "until",
  ],
  "survey.getStats": ["date_from", "date_to", "include_per_question_stats"],
  "sessionRecording.getConsoleLogs": ["after", "before", "level"],
  "group.getAll": ["group_key", "search"],
};

/** The call for one operation, without the network. */
export function buildRequest(c: PosthogConfig, keys: Keys): PosthogRequest {
  const op = `${c.resource}.${c.operation}`;
  const root = `/api/projects/${encodeURIComponent(keys.projectId)}`;
  const f = c.queryFilters as Record<string, unknown>;
  const query: Body = {};
  for (const key of QUERY_OF[op] ?? []) query[key] = f[key];

  const apiKey = (): string => {
    if (!keys.projectApiKey) {
      throw new Error(`PostHog ${op} needs "projectApiKey" in the credential`);
    }
    return keys.projectApiKey;
  };
  const extra = object(c.body, "body") ?? {};
  const app = (method: Call["method"], path: string, body?: Body): Call => ({
    method,
    api: "app",
    path: `${root}${path}`,
    query,
    ...(body ? { body } : {}),
  });
  const ingest = (path: string, body: Body, params?: Body): Call => ({
    method: "POST",
    api: "ingest",
    path,
    body,
    ...(params ? { query: params } : {}),
  });
  const paged = (call: Call, pageMax = 100): PosthogRequest => ({
    call,
    list: { mode: "paged", pageMax },
  });

  // The fields of an item that a create or an update sends. Typed fields replace `body`.
  const fieldsOf = (): Body => {
    const typed: Body = (() => {
      switch (c.resource) {
        case "featureFlag":
          return {
            key: text(c.key),
            name: c.name,
            filters: object(c.filters, "filters"),
            active: c.active,
            tags: list(c.tags),
          };
        case "cohort":
          return {
            name: c.name,
            description: c.description,
            filters: object(c.filters, "filters"),
            query: object(c.query, "query"),
          };
        case "insight":
          return {
            name: c.name,
            description: c.description,
            query: object(c.query, "query"),
            tags: list(c.tags),
          };
        case "dashboard":
        case "action":
          return { name: c.name, description: c.description, tags: list(c.tags) };
        case "annotation":
          return { content: c.content, date_marker: text(c.date_marker), scope: text(c.scope) };
        case "experiment":
          return {
            name: c.name,
            description: c.description,
            feature_flag_key: text(c.feature_flag_key),
            filters: object(c.filters, "filters"),
            type: text(c.type),
            tags: list(c.tags),
          };
        case "survey":
          return {
            name: c.name,
            description: c.description,
            type: text(c.type),
            questions: json(c.questions, "questions", "array"),
          };
        default:
          return {};
      }
    })();
    return { ...extra, ...compact(typed) };
  };

  switch (op) {
    // event: public endpoints
    case "event.capture":
      return {
        call: ingest("/i/v0/e/", {
          api_key: apiKey(),
          ...compact({
            event: need(text(c.event), "event", op),
            distinct_id: need(text(c.distinct_id), "distinct_id", op),
            properties: object(c.properties, "properties"),
            timestamp: text(c.timestamp),
            uuid: text(c.uuid),
          }),
        }),
      };
    case "event.batch": {
      const batch = json(need(c.batch, "batch", op), "batch", "array");
      if (!Array.isArray(batch) || batch.length === 0) {
        throw new Error("PostHog event.batch needs at least one event");
      }
      return { call: ingest("/batch/", { api_key: apiKey(), batch }) };
    }
    case "event.identify":
      return {
        call: ingest("/i/v0/e/", {
          api_key: apiKey(),
          event: "$identify",
          distinct_id: need(text(c.distinct_id), "distinct_id", op),
          properties: compact({
            $set: object(c.set, "$set"),
            $set_once: object(c.set_once, "$set_once"),
            $anon_distinct_id: text(c.anon_distinct_id),
          }),
        }),
      };
    case "event.alias": {
      const distinctId = need(text(c.distinct_id), "distinct_id", op);
      return {
        call: ingest("/i/v0/e/", {
          api_key: apiKey(),
          event: "$create_alias",
          distinct_id: distinctId,
          properties: { distinct_id: distinctId, alias: need(text(c.alias), "alias", op) },
        }),
      };
    }
    case "event.groupIdentify":
      return {
        call: ingest("/i/v0/e/", {
          api_key: apiKey(),
          event: "$groupidentify",
          distinct_id: need(text(c.distinct_id), "distinct_id", op),
          properties: compact({
            $group_type: need(text(c.group_type), "group_type", op),
            $group_key: need(text(c.group_key), "group_key", op),
            $group_set: object(c.group_set, "$group_set"),
          }),
        }),
      };
    case "featureFlag.evaluate":
      return {
        call: ingest(
          "/flags/",
          {
            api_key: apiKey(),
            distinct_id: need(text(c.distinct_id), "distinct_id", op),
            ...compact({
              groups: object(c.groups, "groups"),
              person_properties: object(c.person_properties, "person_properties"),
              group_properties: object(c.group_properties, "group_properties"),
              flag_keys_to_evaluate: list(c.flag_keys_to_evaluate),
            }),
          },
          { v: 2 },
        ),
      };

    // event: private endpoints
    case "event.get":
      return { call: app("GET", `/events/${id(c.id, op)}/`) };
    case "event.getAll":
      return paged(app("GET", "/events/"));

    // person
    case "person.get":
      return { call: app("GET", `/persons/${id(c.id, op)}/`) };
    case "person.getAll":
      return paged(app("GET", "/persons/"));
    case "person.update":
      return {
        call: app("PATCH", `/persons/${id(c.id, op)}/`, {
          properties: need(object(c.properties, "properties"), "properties", op),
        }),
      };
    case "person.updateProperty":
      return {
        call: app("POST", `/persons/${id(c.id, op)}/update_property/`, {
          key: need(text(c.key), "key", op),
          value: jsonValue(need(c.value, "value", op)),
        }),
      };
    case "person.deleteProperty":
      return {
        call: app("POST", `/persons/${id(c.id, op)}/delete_property/`, {
          $unset: need(text(c.key), "key", op),
        }),
      };
    case "person.split":
      return {
        call: app(
          "POST",
          `/persons/${id(c.id, op)}/split/`,
          compact({
            main_distinct_id: text(c.main_distinct_id),
            distinct_ids_to_split: list(c.distinct_ids_to_split),
          }),
        ),
      };
    case "person.bulkDelete": {
      const ids = list(c.ids);
      const distinctIds = list(c.distinct_ids);
      if (!ids && !distinctIds)
        throw new Error('PostHog person.bulkDelete needs "ids" or "distinct_ids"');
      return {
        call: app(
          "POST",
          "/persons/bulk_delete/",
          compact({
            ids,
            distinct_ids: distinctIds,
            delete_events: c.delete_events,
            delete_recordings: c.delete_recordings,
            keep_person: c.keep_person,
          }),
        ),
      };
    }

    // cohort
    case "cohort.getPersons":
      return paged(app("GET", `/cohorts/${id(c.id, op)}/persons/`));
    case "cohort.addPersons":
      return {
        call: app("PATCH", `/cohorts/${id(c.id, op)}/add_persons_to_static_cohort/`, {
          person_ids: need(list(c.person_ids), "person_ids", op),
        }),
      };
    case "cohort.removePerson":
      return {
        call: app("PATCH", `/cohorts/${id(c.id, op)}/remove_person_from_static_cohort/`, {
          person_id: need(text(c.person_id), "person_id", op),
        }),
      };

    // query
    case "query.run": {
      const hogql = text(c.hogql);
      const query = hogql
        ? { kind: "HogQLQuery", query: hogql }
        : need(object(c.query, "query"), "query", op);
      return {
        call: app("POST", "/query/", {
          ...extra,
          ...compact({
            query,
            name: text(c.name),
            refresh: c.refresh,
            client_query_id: text(c.client_query_id),
            async: c.async,
          }),
        }),
      };
    }
    case "query.get":
      return { call: app("GET", `/query/${id(c.id, op)}/`) };
    case "query.cancel":
      return { call: app("DELETE", `/query/${id(c.id, op)}/`) };

    // experiment
    case "experiment.launch":
    case "experiment.pause":
    case "experiment.resume":
    case "experiment.reset":
      return { call: app("POST", `/experiments/${id(c.id, op)}/${c.operation}/`) };
    case "experiment.end":
      return {
        call: app("POST", `/experiments/${id(c.id, op)}/end/`, {
          ...extra,
          ...compact({ conclusion: c.conclusion, conclusion_comment: c.conclusion_comment }),
        }),
      };
    case "experiment.archive":
      return {
        call: app(
          "POST",
          `/experiments/${id(c.id, op)}/archive/`,
          compact({ disable_feature_flag: c.disable_feature_flag }),
        ),
      };
    case "experiment.duplicate":
      return {
        call: app("POST", `/experiments/${id(c.id, op)}/duplicate/`, {
          ...extra,
          ...compact({ name: c.name }),
        }),
      };
    case "experiment.shipVariant":
      return {
        call: app("POST", `/experiments/${id(c.id, op)}/ship_variant/`, {
          ...extra,
          ...compact({
            variant_key: need(text(c.variant_key), "variant_key", op),
            release_to_everyone: c.release_to_everyone,
            conclusion: c.conclusion,
            conclusion_comment: c.conclusion_comment,
          }),
        }),
      };

    // survey
    case "survey.launch":
    case "survey.stop":
      return { call: app("POST", `/surveys/${id(c.id, op)}/${c.operation}/`) };
    case "survey.getResponses":
      return paged(app("GET", `/surveys/${id(c.id, op)}/responses/`));
    case "survey.getStats":
      return { call: app("GET", `/surveys/${id(c.id, op)}/stats/`) };

    // session recording
    case "sessionRecording.getConsoleLogs":
      return paged(app("GET", `/session_recordings/${id(c.id, op)}/console_logs/`));

    // group
    case "group.create":
      return {
        call: app("POST", "/groups/", {
          ...extra,
          ...compact({
            group_type_index: need(c.group_type_index, "group_type_index", op),
            group_key: need(text(c.group_key), "group_key", op),
            group_properties: object(c.group_properties, "group_properties"),
          }),
        }),
      };
    case "group.getAll":
      return paged({
        ...app("GET", "/groups/"),
        query: { ...query, group_type_index: need(c.group_type_index, "group_type_index", op) },
      });
    case "group.find":
      return {
        call: {
          ...app("GET", "/groups/find/"),
          query: {
            group_type_index: need(c.group_type_index, "group_type_index", op),
            group_key: need(text(c.group_key), "group_key", op),
          },
        },
      };
    case "group.updateProperty":
    case "group.deleteProperty": {
      const update = c.operation === "updateProperty";
      const key = need(text(c.key), "key", op);
      return {
        call: {
          ...app(
            "POST",
            `/groups/${update ? "update_property" : "delete_property"}/`,
            update ? { key, value: jsonValue(need(c.value, "value", op)) } : { $unset: key },
          ),
          query: {
            group_type_index: need(c.group_type_index, "group_type_index", op),
            group_key: need(text(c.group_key), "group_key", op),
          },
        },
      };
    }
    case "group.getRelated":
      return {
        call: {
          ...app("GET", "/groups/related/"),
          query: {
            group_type_index: need(c.group_type_index, "group_type_index", op),
            id: need(text(c.group_key), "group_key", op),
          },
        },
        list: { mode: "all" },
      };
    case "group.getTypes":
      return { call: app("GET", "/groups_types/"), list: { mode: "all" } };
  }

  // The items that follow the same pattern: create, get, get many, update, delete.
  const segment = SEGMENTS[c.resource as keyof typeof SEGMENTS];
  if (segment === undefined) throw new Error(`PostHog does not know "${op}"`);
  switch (c.operation) {
    case "create":
      return { call: app("POST", `/${segment}/`, fieldsOf()) };
    case "get":
      return { call: app("GET", `/${segment}/${id(c.id, op)}/`) };
    case "getAll":
      return paged(app("GET", `/${segment}/`));
    case "update":
      return { call: app("PATCH", `/${segment}/${id(c.id, op)}/`, fieldsOf()) };
    case "delete":
      return {
        call: SOFT_DELETE.has(c.resource)
          ? app("PATCH", `/${segment}/${id(c.id, op)}/`, { deleted: true })
          : app("DELETE", `/${segment}/${id(c.id, op)}/`),
      };
  }
  throw new Error(`PostHog does not know "${op}"`);
}
