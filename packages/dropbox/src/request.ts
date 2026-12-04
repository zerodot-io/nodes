// SPDX-License-Identifier: AGPL-3.0-only

export const PAGE_SIZE = 2000;
export const SEARCH_PAGE_SIZE = 1000;
/** A search or list with Return All stops here, so a large account does not fill the memory. */
export const MAX_RESULTS = 10_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const stringOf = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/** A Dropbox path. Empty or "/" means root for list operations. */
export function normalizePath(input: string | undefined, name = "path"): string {
  const value = (input ?? "").trim();
  if (!value || value === "/") return "";
  if (value.startsWith("id:")) return value;
  return value.startsWith("/") ? value : `/${value}`;
}

/** A path that must point at something (not root). */
export function requirePath(input: string | undefined, name: string, operation: string): string {
  const value = normalizePath(input, name);
  if (!value) throw new Error(`"${name}" is needed to ${operation}`);
  return value;
}

export type ListFilter = {
  path?: string;
  recursive?: boolean;
  limit?: number;
};

export function listFolderBody(filter: ListFilter, limit: number) {
  return {
    path: normalizePath(filter.path),
    recursive: filter.recursive ?? false,
    limit: Math.min(Math.max(limit, 1), PAGE_SIZE),
    include_deleted: false,
    include_has_explicit_shared_members: false,
    include_mounted_folders: true,
    include_non_downloadable_files: true,
  };
}

export function listContinueBody(cursor: string) {
  return { cursor };
}

export function getMetadataBody(path: string) {
  return {
    path,
    include_deleted: false,
    include_has_explicit_shared_members: false,
    include_media_info: false,
  };
}

export function downloadArg(path: string) {
  return { path };
}

export function uploadArg(
  path: string,
  options: { mode: "add" | "overwrite"; autorename: boolean; mute: boolean },
) {
  return {
    path,
    mode: options.mode,
    autorename: options.autorename,
    mute: options.mute,
    strict_conflict: false,
  };
}

export function deleteBody(path: string) {
  return { path };
}

export function copyBody(fromPath: string, toPath: string, autorename: boolean) {
  return { from_path: fromPath, to_path: toPath, autorename };
}

export function moveBody(fromPath: string, toPath: string, autorename: boolean) {
  return { from_path: fromPath, to_path: toPath, autorename };
}

export function createFolderBody(path: string, autorename: boolean) {
  return { path, autorename };
}

export function searchBody(query: string, options: { path?: string; limit?: number }) {
  const path = normalizePath(options.path);
  return {
    query,
    options: {
      ...(path ? { path } : {}),
      max_results: Math.min(Math.max(options.limit ?? SEARCH_PAGE_SIZE, 1), SEARCH_PAGE_SIZE),
      filename_only: false,
    },
  };
}

export function searchContinueBody(cursor: string) {
  return { cursor };
}

export type Page<T> = { entries: T[]; cursor?: string; hasMore: boolean };

/** Entries and cursor from list_folder / list_folder/continue. */
export function listPage(answer: unknown): Page<Record<string, unknown>> {
  const body = isRecord(answer) ? answer : {};
  const entries = Array.isArray(body.entries) ? body.entries.filter(isRecord) : [];
  const cursor = stringOf(body.cursor);
  const hasMore = body.has_more === true;
  return { entries, cursor, hasMore };
}

/** Matches and cursor from search_v2 / search/continue_v2. */
export function searchPage(answer: unknown): Page<Record<string, unknown>> {
  const body = isRecord(answer) ? answer : {};
  const matches = Array.isArray(body.matches) ? body.matches.filter(isRecord) : [];
  const cursor = stringOf(body.cursor);
  const hasMore = body.has_more === true;
  return { entries: matches, cursor, hasMore };
}

/** Unwraps `{ metadata: ... }` answers from delete/copy/move/create_folder v2. */
export function metadataOf(answer: unknown): unknown {
  const body = isRecord(answer) ? answer : {};
  return isRecord(body.metadata) ? body.metadata : answer;
}

/** The file name from a Dropbox path or metadata. */
export function nameFromPath(path: string | undefined): string | undefined {
  const value = (path ?? "").replace(/\/+$/, "");
  const part = value.split("/").pop();
  return part || undefined;
}
