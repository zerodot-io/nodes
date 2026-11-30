// SPDX-License-Identifier: AGPL-3.0-only
import {
  configValue,
  dependsOnPath,
  type LoadedOption,
  type LoadOptionsContext,
  type LoadOptionsField,
  type OptionsLoader,
} from "@zerodot/node-sdk";
import { apifyAccess, callApify, dataOf, segment } from "./api";

/** Checks the loader keys of a field. Spread the result in `.meta()`. */
export const loadField = (field: LoadOptionsField): LoadOptionsField => field;

/** Where the ID is in a URL of Apify Console. The editor keeps the group when a URL is pasted. */
export const ACTOR_URL_PATTERN =
  "console\\.apify\\.com/actors/(?!tasks/|runs/)([A-Za-z0-9]+)(?:[/?#].*)?$";
export const TASK_URL_PATTERN = "console\\.apify\\.com/actors/tasks/([A-Za-z0-9]+)(?:[/?#].*)?$";
export const RUN_URL_PATTERN =
  "console\\.apify\\.com/actors(?:/[A-Za-z0-9]+)?/runs/([A-Za-z0-9]+)(?:[/?#].*)?$";

/** The size of a page. */
const PAGE = 100;
/** Apify can sort the Actors of the account by the last run. This list is one page of 1000. */
const ACTOR_PAGE = 1000;

type Row = Record<string, unknown>;

const isObject = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const str = (value: unknown): string => (typeof value === "string" ? value : "");

/** The items of a list answer of Apify, and the cursor of the next page (offset based). */
async function page(
  ctx: LoadOptionsContext,
  path: string,
  query: Record<string, string | number | boolean | undefined>,
): Promise<{ items: Row[]; next: string | null }> {
  const offset = Number(ctx.cursor ?? 0) || 0;
  const limit = Number(query.limit);
  const answer = dataOf(
    await callApify(
      apifyAccess(ctx.credential),
      { method: "GET", path, query: { ...query, offset } },
      { signal: ctx.signal },
    ),
  );
  const items = (Array.isArray(answer.items) ? answer.items : []).filter(isObject);
  const total = typeof answer.total === "number" ? answer.total : undefined;
  const count = typeof answer.count === "number" ? answer.count : items.length;
  const more = total !== undefined ? offset + count < total : count >= limit;
  return { items, next: more && count > 0 ? String(offset + count) : null };
}

/** Does the text match the search text, without case? */
const matcher = (search: string | undefined) => {
  const term = (search ?? "").trim().toLowerCase();
  return (...values: unknown[]) =>
    term === "" || values.some((value) => str(value).toLowerCase().includes(term));
};

const actorOption = (actor: Row): LoadedOption => ({
  label: actor.title
    ? `${str(actor.title)} (${str(actor.username)}/${str(actor.name)})`
    : `${str(actor.username)}/${str(actor.name)}`,
  value: str(actor.id),
  description: str(actor.description) || str(actor.name),
});

/** The Actors that the account ran lately, newest run first. A search filters by title and name. */
async function recentActors(ctx: LoadOptionsContext) {
  const { items, next } = await page(ctx, "/v2/acts", {
    limit: ACTOR_PAGE,
    sortBy: "stats.lastRunStartedAt",
    desc: true,
  });
  const matches = matcher(ctx.search);
  return {
    options: items.filter((a) => matches(a.title, a.name)).map(actorOption),
    nextCursor: next,
  };
}

/** Choose from the Actors of the account, or from Apify Store (`actorSource`). */
export const listActors: OptionsLoader = async (ctx) => {
  if (configValue(ctx.config, dependsOnPath("actorSource", ctx.path)) !== "store")
    return await recentActors(ctx);
  const { items, next } = await page(ctx, "/v2/store", {
    limit: PAGE,
    search: ctx.search?.trim() || undefined,
  });
  return { options: items.map(actorOption), nextCursor: next };
};

/** The Actors of the account, for the operations that read runs. */
export const listUserActors: OptionsLoader = async (ctx) => await recentActors(ctx);

export const listActorTasks: OptionsLoader = async (ctx) => {
  const { items, next } = await page(ctx, "/v2/actor-tasks", { limit: PAGE });
  const matches = matcher(ctx.search);
  return {
    options: items
      .filter((task) => matches(task.title, task.name))
      .map((task) => ({
        label: str(task.title) || str(task.name),
        value: str(task.id),
        description: str(task.name),
      })),
    nextCursor: next,
  };
};

export const listRuns: OptionsLoader = async (ctx) => {
  const { items, next } = await page(ctx, "/v2/actor-runs", { limit: PAGE, desc: 1 });
  return {
    options: items.map((run) => {
      const finished = str(run.finishedAt);
      const time = finished
        ? `${new Date(finished).toDateString()} ${new Date(finished).toLocaleTimeString()}`
        : undefined;
      return {
        label: [time, str(run.status)].filter(Boolean).join(" - ") || str(run.id),
        value: str(run.id),
        description: str(run.status),
      };
    }),
    nextCursor: next,
  };
};

export const listKeyValueStores: OptionsLoader = async (ctx) => {
  const { items, next } = await page(ctx, "/v2/key-value-stores", { limit: PAGE });
  return {
    options: items.map((store) => ({
      label: str(store.name) || str(store.id),
      value: str(store.id),
      description: str(store.name) || undefined,
    })),
    nextCursor: next,
  };
};

/** The keys of the store in `storeId`. Apify pages keys with `exclusiveStartKey`. */
export const listRecordKeys: OptionsLoader = async (ctx) => {
  const storeId = str(configValue(ctx.config, dependsOnPath("storeId", ctx.path))).trim();
  if (storeId === "") return [];
  const answer = dataOf(
    await callApify(
      apifyAccess(ctx.credential),
      {
        method: "GET",
        path: `/v2/key-value-stores/${segment(storeId, "storeId")}/keys`,
        query: { limit: PAGE, exclusiveStartKey: ctx.cursor },
      },
      { signal: ctx.signal },
    ),
  );
  const items = (Array.isArray(answer.items) ? answer.items : []).filter(isObject);
  const next = answer.isTruncated === true ? str(answer.nextExclusiveStartKey) : "";
  return {
    options: items.map((item) => ({ label: str(item.key), value: str(item.key) })),
    nextCursor: next || null,
  };
};
