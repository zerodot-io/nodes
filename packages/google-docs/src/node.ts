// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import {
  type CallOptions,
  callDocs,
  DOCS_OAUTH2_CREDENTIAL,
  DOCS_SERVICE_ACCOUNT_CREDENTIAL,
  docsToken,
} from "./api";
import { type DocsConfig, docsConfig } from "./config";
import { GOOGLE_DOCS_ICON } from "./icon";
import {
  batchUpdateRequest,
  createDocumentRequest,
  getDocumentRequest,
  insertTextRequest,
  parseDocumentId,
  replaceAllTextRequest,
} from "./request";

type Call = (request: import("./api").DocsRequest) => Promise<unknown>;

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || value === "" || (typeof value === "string" && !value.trim())) {
    throw new Error(`"${name}" is needed to ${operation}`);
  }
  return value;
};

async function runDocument(call: Call, config: DocsConfig): Promise<unknown> {
  const { operation } = config;

  switch (operation) {
    case "create":
      return await call(createDocumentRequest(config.title));
    case "get": {
      const id = parseDocumentId(config.documentId);
      return await call(
        getDocumentRequest(id, {
          includeTabsContent: config.includeTabsContent,
          suggestionsViewMode: config.suggestionsViewMode,
        }),
      );
    }
    case "insertText": {
      const id = parseDocumentId(config.documentId);
      return await call(
        insertTextRequest(id, {
          text: need(config.text, "text", operation),
          insertMode: config.insertMode,
          index: config.index,
          segmentId: config.segmentId,
          tabId: config.tabId,
        }),
      );
    }
    case "replaceAllText": {
      const id = parseDocumentId(config.documentId);
      return await call(
        replaceAllTextRequest(id, {
          searchText: need(config.searchText, "searchText", operation),
          replaceText: config.replaceText,
          matchCase: config.matchCase,
        }),
      );
    }
    case "batchUpdate": {
      const id = parseDocumentId(config.documentId);
      const requests = config.requests;
      if (!Array.isArray(requests) || requests.length === 0) {
        throw new Error('"requests" is needed to batchUpdate');
      }
      return await call(batchUpdateRequest(id, requests));
    }
  }

  throw new Error(`"${operation}" is not an operation of "document"`);
}

export default defineNode({
  type: "google_docs.api",
  label: "Google Docs",
  description: "Create and edit Google Docs documents",
  category: "integration",
  app: "Google Docs",
  actions: [
    { label: "Create a document", config: { resource: "document", operation: "create" } },
    { label: "Get a document", config: { resource: "document", operation: "get" } },
    {
      label: "Insert text in a document",
      config: { resource: "document", operation: "insertText" },
    },
    {
      label: "Replace all text in a document",
      config: { resource: "document", operation: "replaceAllText" },
    },
    {
      label: "Run a batch update in a document",
      config: { resource: "document", operation: "batchUpdate" },
    },
  ],
  icon: "File02Icon",
  iconUrl: GOOGLE_DOCS_ICON,
  config: docsConfig,
  defaultConfig: {
    authentication: "oAuth2",
    resource: "document",
    operation: "get",
    documentId: "",
    includeTabsContent: false,
    suggestionsViewMode: "DEFAULT_FOR_CURRENT_ACCESS",
    insertMode: "end",
    replaceText: "",
    matchCase: false,
    timeoutMs: 30_000,
  },
  credentialTypes: [DOCS_OAUTH2_CREDENTIAL, DOCS_SERVICE_ACCOUNT_CREDENTIAL],
  credentialRules: {
    [DOCS_OAUTH2_CREDENTIAL]: { showWhen: { authentication: ["oAuth2"] } },
    [DOCS_SERVICE_ACCOUNT_CREDENTIAL]: { showWhen: { authentication: ["serviceAccount"] } },
  },
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "document")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const options: CallOptions = { signal, timeoutMs: config.timeoutMs };
    const token = await docsToken(credential, options);
    const call: Call = (request) => callDocs(token, request, options);
    return { port: "out", data: await runDocument(call, config) };
  },
});
