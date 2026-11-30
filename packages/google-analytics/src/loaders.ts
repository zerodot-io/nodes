// SPDX-License-Identifier: AGPL-3.0-only
import type { LoadedOption, LoadOptionsContext } from "@zerodot/node-sdk";
import { analyticsToken, callAnalytics } from "./api";
import { parsePropertyId } from "./request";

const LOAD_TIMEOUT_MS = 20_000;
/** The most pages of one list, so a loop never runs for ever. */
const MAX_PAGES = 50;

type Rec = Record<string, unknown>;

const isRecord = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const records = (value: unknown): Rec[] => (Array.isArray(value) ? value.filter(isRecord) : []);
const text = (value: unknown): string => (typeof value === "string" ? value : "");

const get = async (
  context: LoadOptionsContext,
  api: "admin" | "data" | "legacy",
  path: string,
  query: Record<string, string | undefined> = {},
): Promise<Rec> => {
  const answer = await callAnalytics(
    analyticsToken(context.credential),
    { api, method: "GET", path, query, action: "load the options" },
    { signal: context.signal, timeoutMs: LOAD_TIMEOUT_MS },
  );
  return isRecord(answer) ? answer : {};
};

/** Sort by label, as the lists of the app do. Not by case. */
export const sortOptions = (options: LoadedOption[]): LoadedOption[] =>
  [...options].sort((a, b) => a.label.toLowerCase().localeCompare(b.label.toLowerCase()));

/** The GA4 properties of all accounts: the Admin API account summaries. */
export async function properties(context: LoadOptionsContext): Promise<LoadedOption[]> {
  const options: LoadedOption[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = await get(context, "admin", "/v1beta/accountSummaries", {
      pageSize: "200",
      pageToken,
    });
    for (const account of records(answer.accountSummaries)) {
      for (const property of records(account.propertySummaries)) {
        const name = text(property.property);
        const value = name.split("/")[1] || name;
        if (!value) continue;
        options.push({
          label: text(property.displayName) || value,
          value,
          description: text(account.displayName) || undefined,
        });
      }
    }
    pageToken = text(answer.nextPageToken) || undefined;
    if (!pageToken) break;
  }
  return sortOptions(options);
}

/** The Universal Analytics views of all accounts. */
export async function views(context: LoadOptionsContext): Promise<LoadedOption[]> {
  const answer = await get(
    context,
    "legacy",
    "/analytics/v3/management/accounts/~all/webproperties/~all/profiles",
  );
  return sortOptions(
    records(answer.items).map((item) => ({
      label: text(item.name),
      value: text(item.id),
      description: text(item.websiteUrl) || undefined,
    })),
  );
}

/** The property of the editor. The loader does not run while it is empty. */
const propertyOf = (context: LoadOptionsContext): string => {
  const value = context.config.propertyId;
  return parsePropertyId(typeof value === "string" ? value : undefined);
};

async function ga4Metadata(
  context: LoadOptionsContext,
  field: "metrics" | "dimensions",
): Promise<LoadedOption[]> {
  const answer = await get(
    context,
    "data",
    `/v1beta/properties/${encodeURIComponent(propertyOf(context))}/metadata`,
    { fields: field },
  );
  return sortOptions(
    records(answer[field]).map((item) => ({
      label: text(item.uiName),
      value: text(item.apiName),
      description: text(item.description) || undefined,
    })),
  );
}

export const ga4Metrics = (context: LoadOptionsContext) => ga4Metadata(context, "metrics");
export const ga4Dimensions = (context: LoadOptionsContext) => ga4Metadata(context, "dimensions");

/** The columns of Universal Analytics. A deprecated column is left out. */
async function uaColumns(
  context: LoadOptionsContext,
  type: "METRIC" | "DIMENSION",
): Promise<LoadedOption[]> {
  const answer = await get(context, "legacy", "/analytics/v3/metadata/ga/columns");
  const options: LoadedOption[] = [];
  for (const item of records(answer.items)) {
    const attributes = isRecord(item.attributes) ? item.attributes : {};
    if (attributes.type !== type || attributes.status === "DEPRECATED") continue;
    options.push({
      label: text(attributes.uiName),
      value: text(item.id),
      description: text(attributes.description) || undefined,
    });
  }
  return sortOptions(options);
}

export const uaMetrics = (context: LoadOptionsContext) => uaColumns(context, "METRIC");
export const uaDimensions = (context: LoadOptionsContext) => uaColumns(context, "DIMENSION");
