// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callGraph,
  clearTokenCache,
  GRAPH_SCOPE,
  graphError,
  graphToken,
  OUTLOOK_OAUTH2_CREDENTIAL,
} from "./api";
import { outlookConfig } from "./config";
import { outlookOAuth2, outlookOAuth2Credential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest, parseRecipients } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: OUTLOOK_OAUTH2_CREDENTIAL,
  data: {
    tenant: "common",
    clientId: "client-id",
    clientSecret: "client-secret",
    accessToken: "ms-secret-token",
    refreshToken: "refresh-secret",
    expiresAt: "2099-01-01T00:00:00.000Z",
  },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string>; text?: string };

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body =
      answer.text ??
      (answer.status === 202 || answer.status === 204 ? "" : JSON.stringify(answer.body ?? {}));
    return new Response(answer.status === 202 || answer.status === 204 ? null : body, {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const headersOf = (call: Call | undefined): Record<string, string> =>
  call?.init.headers as Record<string, string>;
const urlOf = (call: Call | undefined): URL => new URL(String(call?.url));

const run = async (config: Record<string, unknown>, cred: Cred | null = credential) => {
  const definition = def("microsoft_outlook.api");
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential: cred,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

beforeEach(() => clearTokenCache());
afterEach(() => mock.restoreAll());

describe("outlook config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(outlookConfig.safeParse({ resource: "folder", operation: "send" }).success, false);
    assert.equal(outlookConfig.safeParse({ resource: "message", operation: "list" }).success, true);
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["microsoft_outlook.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["microsoft_outlook.oauth2"],
    );
  });

  it("requires fields for send and get", () => {
    assert.equal(
      outlookConfig.safeParse({ resource: "message", operation: "send", to: "a@b.com" }).success,
      false,
    );
    assert.equal(
      outlookConfig.safeParse({
        resource: "message",
        operation: "send",
        to: "a@b.com",
        subject: "Hi",
      }).success,
      true,
    );
    assert.equal(outlookConfig.safeParse({ resource: "message", operation: "get" }).success, false);
  });
});

describe("outlook credential", () => {
  it("has Microsoft OAuth2 preset and scopes", () => {
    const oauth2 = outlookOAuth2({});
    assert.deepEqual(oauth2.scopes, GRAPH_SCOPE);
    assert.equal(oauth2.authentication, "body");
  });

  it("signs in and refreshes with the tenant of the credential", () => {
    const oauth2 = outlookOAuth2({ tenant: "contoso.com" });
    assert.equal(
      oauth2.authUrl,
      "https://login.microsoftonline.com/contoso.com/oauth2/v2.0/authorize",
    );
    assert.equal(
      oauth2.tokenUrl,
      "https://login.microsoftonline.com/contoso.com/oauth2/v2.0/token",
    );
    assert.equal(
      outlookOAuth2({}).tokenUrl,
      "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    );
  });

  it("shows the message ID only where a message is read, replied to, or a draft is sent", () => {
    const shown = (key: "messageId" | "to" | "subject" | "body") => {
      const meta = outlookConfig.shape[key].meta() as { showWhen?: unknown } | undefined;
      return JSON.stringify(meta?.showWhen);
    };
    const messageId = shown("messageId");
    const to = JSON.parse(shown("to")) as { resource: string[]; operation: string[] }[];
    assert.deepEqual(to, [
      { resource: ["message"], operation: ["send"] },
      { resource: ["draft"], operation: ["create"] },
    ]);
    const id = JSON.parse(messageId) as { resource: string[]; operation: string[] }[];
    assert.deepEqual(id, [
      { resource: ["message"], operation: ["get", "reply"] },
      { resource: ["draft"], operation: ["send"] },
    ]);
  });

  it("tests the credential with the me endpoint", async () => {
    const calls = mockFetch([{ body: { id: "u1", displayName: "User" } }]);
    await outlookOAuth2Credential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1.0/me");
    assert.equal(
      urlOf(calls[0]).searchParams.get("$select"),
      "id,displayName,mail,userPrincipalName",
    );
    assert.equal(headersOf(calls[0]).authorization, "Bearer ms-secret-token");
  });

  it("refreshes the access token when expired", async () => {
    const calls = mockFetch([
      { body: { access_token: "new-token", expires_in: 3600 } },
      { body: { value: [] } },
    ]);
    const expired: Cred = {
      type: OUTLOOK_OAUTH2_CREDENTIAL,
      data: {
        tenant: "contoso.com",
        clientId: "client-id",
        clientSecret: "client-secret",
        accessToken: "old-token",
        refreshToken: "refresh-secret",
        expiresAt: "2000-01-01T00:00:00.000Z",
      },
    };
    await run({ resource: "folder", operation: "list" }, expired);
    assert.equal(calls[0]?.url, "https://login.microsoftonline.com/contoso.com/oauth2/v2.0/token");
    const form = new URLSearchParams(String(calls[0]?.init.body));
    assert.equal(form.get("grant_type"), "refresh_token");
    assert.equal(form.get("refresh_token"), "refresh-secret");
    assert.equal(headersOf(calls[1]).authorization, "Bearer new-token");
  });
});

describe("outlook requests", () => {
  it("parses recipients from comma-separated strings", () => {
    assert.deepEqual(parseRecipients("Alice <a@b.com>, b@c.com"), [
      { emailAddress: { name: "Alice", address: "a@b.com" } },
      { emailAddress: { address: "b@c.com" } },
    ]);
  });

  it("builds message.list request", () => {
    const request = buildRequest(
      outlookConfig.parse({
        resource: "message",
        operation: "list",
        folderId: "Inbox",
        top: 25,
        filter: "isRead eq false",
      }),
    );
    assert.deepEqual(request, {
      method: "GET",
      path: "/v1.0/me/mailFolders/Inbox/messages",
      query: { $top: 25, $filter: "isRead eq false" },
      action: "list the messages",
    });
  });

  it("builds message.get request with Prefer header", () => {
    const request = buildRequest(
      outlookConfig.parse({
        resource: "message",
        operation: "get",
        messageId: "msg/1",
        bodyType: "html",
      }),
    );
    assert.equal(request.method, "GET");
    assert.equal(request.path, "/v1.0/me/messages/msg%2F1");
    assert.equal(request.headers?.Prefer, 'outlook.body-content-type="html"');
  });

  it("builds message.send request", () => {
    const request = buildRequest(
      outlookConfig.parse({
        resource: "message",
        operation: "send",
        to: "a@b.com, c@d.com",
        cc: "e@f.com",
        subject: "Hello",
        bodyType: "html",
        body: "<p>Hi</p>",
        saveToSentItems: false,
      }),
    );
    assert.deepEqual(request, {
      method: "POST",
      path: "/v1.0/me/sendMail",
      body: {
        message: {
          subject: "Hello",
          body: { contentType: "HTML", content: "<p>Hi</p>" },
          toRecipients: [
            { emailAddress: { address: "a@b.com" } },
            { emailAddress: { address: "c@d.com" } },
          ],
          ccRecipients: [{ emailAddress: { address: "e@f.com" } }],
        },
        saveToSentItems: false,
      },
      action: "send the message",
    });
  });

  it("builds message.reply, draft.create, draft.send, folder.list", () => {
    assert.deepEqual(
      buildRequest(
        outlookConfig.parse({
          resource: "message",
          operation: "reply",
          messageId: "m1",
          comment: "Thanks",
        }),
      ),
      {
        method: "POST",
        path: "/v1.0/me/messages/m1/reply",
        body: { comment: "Thanks" },
        action: "reply to the message",
      },
    );
    assert.equal(
      buildRequest(
        outlookConfig.parse({
          resource: "draft",
          operation: "create",
          to: "a@b.com",
          subject: "S",
        }),
      ).path,
      "/v1.0/me/messages",
    );
    assert.equal(
      buildRequest(outlookConfig.parse({ resource: "draft", operation: "send", messageId: "d1" }))
        .path,
      "/v1.0/me/messages/d1/send",
    );
    const folders = buildRequest(
      outlookConfig.parse({ resource: "folder", operation: "list", top: 10 }),
    );
    assert.equal(folders.path, "/v1.0/me/mailFolders");
    assert.equal(folders.query?.includeHiddenFolders, "true");
  });
});

describe("outlook node run", () => {
  it("sends bearer auth and JSON body", async () => {
    const calls = mockFetch([{ status: 202 }]);
    const result = await run({
      resource: "message",
      operation: "send",
      to: "a@b.com",
      subject: "Hello",
      body: "Hi",
    });
    assert.equal(calls[0]?.url, "https://graph.microsoft.com/v1.0/me/sendMail");
    assert.equal(headersOf(calls[0]).authorization, "Bearer ms-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(result, { port: "out", data: {} });
  });

  it("returns list page and follows @odata.nextLink when returnAll is true", async () => {
    const calls = mockFetch([
      {
        body: {
          value: [{ id: "1" }],
          "@odata.nextLink":
            "https://graph.microsoft.com/v1.0/me/mailFolders/Inbox/messages?$skip=1",
        },
      },
      { body: { value: [{ id: "2" }] } },
    ]);
    const result = await run({
      resource: "message",
      operation: "list",
      folderId: "Inbox",
      returnAll: true,
    });
    assert.equal(calls.length, 2);
    assert.equal(
      calls[1]?.url,
      "https://graph.microsoft.com/v1.0/me/mailFolders/Inbox/messages?$skip=1",
    );
    assert.deepEqual(result, {
      port: "out",
      data: { value: [{ id: "1" }, { id: "2" }] },
    });
  });

  it("maps Graph errors and does not leak the token", async () => {
    mockFetch([
      {
        status: 401,
        body: { error: { code: "InvalidAuthenticationToken", message: "Bad token" } },
      },
    ]);
    await assert.rejects(
      callGraph("ms-secret-token", { method: "GET", path: "/v1.0/me", action: "check" }, options),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.match(message, /InvalidAuthenticationToken/);
        assert.match(message, /Connect the credential again/);
        assert.doesNotMatch(message, /ms-secret-token/);
        return true;
      },
    );
  });

  it("retries 429 responses", async () => {
    const calls = mockFetch([
      {
        status: 429,
        body: { error: { code: "TooManyRequests", message: "throttle" } },
        headers: { "retry-after": "0" },
      },
      { body: { value: [] } },
    ]);
    const result = await run({ resource: "folder", operation: "list" });
    assert.equal(calls.length, 2);
    assert.deepEqual(result, { port: "out", data: { value: [] } });
  });

  it("fails without the right credential", async () => {
    await assert.rejects(
      run({ resource: "folder", operation: "list" }, null),
      /needs a Microsoft Outlook credential/,
    );
  });
});

describe("graph error helper", () => {
  it("formats errors without leaking secrets", () => {
    const error = graphError(
      403,
      { error: { code: "ErrorAccessDenied", message: "Denied" } },
      "send the message",
    );
    assert.match(error.message, /ErrorAccessDenied/);
    assert.doesNotMatch(error.message, /ms-secret-token/);
  });
});
