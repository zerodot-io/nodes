// SPDX-License-Identifier: AGPL-3.0-only
import type { DocsRequest } from "./api";

const ID = /^[A-Za-z0-9_-]+$/;
const seg = encodeURIComponent;

/** The ID of a document, from its URL or the bare ID. */
export function parseDocumentId(input: string | undefined): string {
  const value = (input ?? "").trim();
  if (!value) throw new Error('"documentId" is needed: the URL of the document, or its ID');
  const fromUrl = /\/document\/d\/([A-Za-z0-9_-]+)/.exec(value)?.[1];
  if (fromUrl) return fromUrl;
  if (ID.test(value)) return value;
  throw new Error(`"${value}" is not a document URL or ID`);
}

export function createDocumentRequest(title: string | undefined): DocsRequest {
  const body: Record<string, unknown> = {};
  if (title?.trim()) body.title = title.trim();
  return { method: "POST", path: "", body, action: "create the document" };
}

export function getDocumentRequest(
  id: string,
  options: { includeTabsContent?: boolean; suggestionsViewMode?: string } = {},
): DocsRequest {
  return {
    method: "GET",
    path: `/${seg(id)}`,
    query: {
      suggestionsViewMode: options.suggestionsViewMode,
      includeTabsContent: options.includeTabsContent ? "true" : undefined,
    },
    action: "get the document",
  };
}

export function batchUpdateRequest(
  id: string,
  requests: unknown[],
  action = "update the document",
): DocsRequest {
  return {
    method: "POST",
    path: `/${seg(id)}:batchUpdate`,
    body: { requests },
    action,
  };
}

type LocationOptions = {
  segmentId?: string;
  tabId?: string;
};

function segmentLocation(options: LocationOptions): Record<string, string> {
  const location: Record<string, string> = {};
  const segmentId = options.segmentId?.trim();
  const tabId = options.tabId?.trim();
  if (segmentId) location.segmentId = segmentId;
  if (tabId) location.tabId = tabId;
  return location;
}

export function insertTextRequest(
  id: string,
  options: {
    text: string;
    insertMode: "index" | "end";
    index?: number;
    segmentId?: string;
    tabId?: string;
  },
): DocsRequest {
  const location = segmentLocation(options);
  const insertText: Record<string, unknown> = { text: options.text };
  if (options.insertMode === "end") {
    insertText.endOfSegmentLocation = location;
  } else {
    if (typeof options.index !== "number" || !Number.isInteger(options.index)) {
      throw new Error('"index" is needed when inserting at an index');
    }
    insertText.location = { index: options.index, ...location };
  }
  return batchUpdateRequest(id, [{ insertText }], "insert text");
}

export function replaceAllTextRequest(
  id: string,
  options: { searchText: string; replaceText: string; matchCase: boolean },
): DocsRequest {
  return batchUpdateRequest(
    id,
    [
      {
        replaceAllText: {
          replaceText: options.replaceText,
          containsText: { text: options.searchText, matchCase: options.matchCase },
        },
      },
    ],
    "replace text",
  );
}
