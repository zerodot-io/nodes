// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import {
  callGraph,
  callGraphList,
  clearTokenCache,
  graphError,
  graphToken,
  TEAMS_OAUTH2_CREDENTIAL,
} from "./api";
import { teamsConfig } from "./config";
import { teamsOAuth2, teamsOAuth2Credential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: TEAMS_OAUTH2_CREDENTIAL,
  data: {
    tenant: "contoso",
    clientId: "client-id",
    clientSecret: "client-secret",
    accessToken: "graph-secret-token",
    refreshToken: "refresh-secret-token",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string> };

function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    const body = answer.status === 204 ? null : JSON.stringify(answer.body ?? {});
    return new Response(body, {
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
  const definition = def("microsoft_teams.api");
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

afterEach(() => {
  mock.restoreAll();
  clearTokenCache();
});

describe("microsoft teams config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(teamsConfig.safeParse({ resource: "team", operation: "send" }).success, false);
    assert.equal(
      teamsConfig.safeParse({ resource: "team", operation: "listJoined" }).success,
      true,
    );
  });

  it("has the node and credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["microsoft_teams.api"],
    );
    assert.deepEqual(
      credentialTypes.map((entry) => entry.type),
      ["microsoft_teams.oauth2"],
    );
  });

  it("requires fields for send and reply operations", () => {
    assert.equal(
      teamsConfig.safeParse({
        resource: "channelMessage",
        operation: "send",
        teamId: "t1",
        channelId: "c1",
      }).success,
      false,
    );
    assert.equal(
      teamsConfig.safeParse({
        resource: "channelMessage",
        operation: "reply",
        teamId: "t1",
        channelId: "c1",
        messageId: "m1",
        content: "hello",
      }).success,
      true,
    );
  });

  it("caps list top at 50", () => {
    assert.equal(
      teamsConfig.safeParse({ resource: "chat", operation: "list", top: 51 }).success,
      false,
    );
  });
});

describe("microsoft teams credential", () => {
  it("builds tenant-aware OAuth2 URLs", () => {
    const oauth2 = teamsOAuth2({ tenant: "my-tenant" });
    assert.equal(
      oauth2.authUrl,
      "https://login.microsoftonline.com/my-tenant/oauth2/v2.0/authorize",
    );
    assert.equal(oauth2.tokenUrl, "https://login.microsoftonline.com/my-tenant/oauth2/v2.0/token");
    assert.ok(oauth2.scopes.includes("ChannelMessage.Send"));
    assert.ok(oauth2.scopes.includes("offline_access"));
  });

  it("defaults tenant to common", () => {
    const oauth2 = teamsOAuth2({});
    assert.match(oauth2.authUrl, /\/common\/oauth2\/v2\.0\/authorize$/);
  });

  it("tests the credential with /me", async () => {
    const calls = mockFetch([{ body: { id: "u1", displayName: "Ada" } }]);
    await teamsOAuth2Credential.test?.(credential as never);
    assert.equal(urlOf(calls[0]).pathname, "/v1.0/me");
    assert.equal(urlOf(calls[0]).searchParams.get("$select"), "id,displayName");
    assert.equal(headersOf(calls[0]).authorization, "Bearer graph-secret-token");
  });

  it("refreshes an expired token with the Microsoft refresh flow", async () => {
    const calls = mockFetch([{ body: { access_token: "fresh-token", expires_in: 3600 } }]);
    const expired: Cred = {
      type: TEAMS_OAUTH2_CREDENTIAL,
      data: {
        tenant: "contoso",
        clientId: "client-id",
        clientSecret: "client-secret",
        accessToken: "old-token",
        refreshToken: "refresh-secret-token",
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      },
    };
    const token = await graphToken(expired, options);
    assert.equal(token, "fresh-token");
    assert.equal(calls[0]?.url, "https://login.microsoftonline.com/contoso/oauth2/v2.0/token");
    const body = new URLSearchParams(String(calls[0]?.init.body));
    assert.equal(body.get("grant_type"), "refresh_token");
    assert.equal(body.get("client_id"), "client-id");
    assert.equal(body.get("refresh_token"), "refresh-secret-token");
  });

  it("fails without the right credential", async () => {
    await assert.rejects(graphToken(null, options), /needs a Microsoft Teams OAuth2 credential/);
  });
});

describe("microsoft teams requests", () => {
  it("builds team.listJoined", () => {
    const request = buildRequest(teamsConfig.parse({ resource: "team", operation: "listJoined" }));
    assert.deepEqual(request, {
      method: "GET",
      path: "/me/joinedTeams",
      action: "list joined teams",
    });
  });

  it("does not send $top to joined teams or channel list", () => {
    const channels = buildRequest(
      teamsConfig.parse({ resource: "channel", operation: "list", teamId: "t1" }),
    );
    assert.equal(channels.query, undefined);
    assert.equal(channels.path, "/teams/t1/channels");
  });

  it("does not ask for a channel ID on channel list", () => {
    const shown = teamsConfig.shape.channelId.meta() as {
      showWhen?: { resource: string[]; operation: string[] }[];
    };
    const forList = (shown.showWhen ?? []).some(
      (rule) => rule.resource.includes("channel") && rule.operation.includes("list"),
    );
    assert.equal(forList, false);
    assert.equal(
      teamsConfig.safeParse({ resource: "channel", operation: "list", teamId: "t1" }).success,
      true,
    );
  });

  it("builds channel requests and encodes IDs", () => {
    const list = buildRequest(
      teamsConfig.parse({ resource: "channel", operation: "list", teamId: "team/1" }),
    );
    assert.equal(list.path, "/teams/team%2F1/channels");

    const get = buildRequest(
      teamsConfig.parse({
        resource: "channel",
        operation: "get",
        teamId: "team:1",
        channelId: "19:abc@thread.tacv2",
      }),
    );
    assert.equal(get.path, "/teams/team%3A1/channels/19%3Aabc%40thread.tacv2");
  });

  it("builds channel message send and reply requests", () => {
    const send = buildRequest(
      teamsConfig.parse({
        resource: "channelMessage",
        operation: "send",
        teamId: "t1",
        channelId: "c1",
        contentType: "text",
        content: "hello",
      }),
    );
    assert.deepEqual(send, {
      method: "POST",
      path: "/teams/t1/channels/c1/messages",
      body: { body: { contentType: "text", content: "hello" } },
      action: "send a channel message",
    });

    const reply = buildRequest(
      teamsConfig.parse({
        resource: "channelMessage",
        operation: "reply",
        teamId: "t1",
        channelId: "c1",
        messageId: "m/1",
        content: "reply",
      }),
    );
    assert.equal(reply.path, "/teams/t1/channels/c1/messages/m%2F1/replies");
  });

  it("builds chat and chat message requests", () => {
    const chats = buildRequest(teamsConfig.parse({ resource: "chat", operation: "list", top: 20 }));
    assert.deepEqual(chats, {
      method: "GET",
      path: "/me/chats",
      query: { $top: 20 },
      action: "list chats",
    });

    const send = buildRequest(
      teamsConfig.parse({
        resource: "chatMessage",
        operation: "send",
        chatId: "19:chat@thread.v2",
        content: "hi",
      }),
    );
    assert.equal(send.path, "/chats/19%3Achat%40thread.v2/messages");
    assert.deepEqual(send.body, { body: { contentType: "html", content: "hi" } });
  });
});

describe("microsoft teams network calls", () => {
  it("sends bearer auth and JSON body", async () => {
    const calls = mockFetch([{ body: { id: "m1" } }]);
    const result = await run({
      resource: "chatMessage",
      operation: "send",
      chatId: "chat1",
      contentType: "html",
      content: "<p>Hello</p>",
    });

    assert.equal(calls[0]?.url, "https://graph.microsoft.com/v1.0/chats/chat1/messages");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(headersOf(calls[0]).authorization, "Bearer graph-secret-token");
    assert.equal(headersOf(calls[0])["content-type"], "application/json");
    assert.deepEqual(bodyOf(calls[0]), { body: { contentType: "html", content: "<p>Hello</p>" } });
    assert.deepEqual(result, { port: "out", data: { id: "m1" } });
  });

  it("collects paginated list results", async () => {
    const calls = mockFetch([
      {
        body: {
          value: [{ id: "1" }],
          "@odata.nextLink": "https://graph.microsoft.com/v1.0/me/chats?$skiptoken=abc",
        },
      },
      { body: { value: [{ id: "2" }] } },
    ]);

    const result = await run({ resource: "chat", operation: "list", returnAll: true });
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }, { id: "2" }] });
    assert.equal(calls[1]?.url, "https://graph.microsoft.com/v1.0/me/chats?$skiptoken=abc");
  });

  it("respects top when returnAll is false", async () => {
    mockFetch([{ body: { value: [{ id: "1" }, { id: "2" }, { id: "3" }] } }]);
    const result = await run({ resource: "chat", operation: "list", returnAll: false, top: 2 });
    assert.deepEqual(result, { port: "out", data: [{ id: "1" }, { id: "2" }] });
  });

  it("retries 429 responses with Retry-After", async () => {
    const calls = mockFetch([
      {
        status: 429,
        body: { error: { code: "TooManyRequests", message: "slow down" } },
        headers: { "retry-after": "0" },
      },
      { body: { value: [{ id: "t1" }] } },
    ]);

    const result = await run({ resource: "team", operation: "listJoined" });
    assert.deepEqual(result, { port: "out", data: [{ id: "t1" }] });
    assert.equal(calls.length, 2);
  });

  it("maps Graph errors and status hints", async () => {
    mockFetch([{ status: 403, body: { error: { code: "Forbidden", message: "nope" } } }]);
    await assert.rejects(
      run({ resource: "team", operation: "listJoined" }),
      /Forbidden.*permissions/,
    );
  });

  it("never leaks the access token in errors", async () => {
    mockFetch([
      {
        status: 401,
        body: { error: { code: "InvalidAuthenticationToken", message: "bad token" } },
      },
    ]);
    await assert.rejects(
      callGraph(
        "graph-secret-token",
        { method: "GET", path: "/me", action: "check the credential" },
        options,
      ),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        assert.doesNotMatch(message, /graph-secret-token/);
        assert.match(message, /InvalidAuthenticationToken/);
        return true;
      },
    );
  });
});

describe("microsoft teams helpers", () => {
  it("formats Graph errors", () => {
    const error = graphError(
      404,
      { error: { code: "NotFound", message: "missing" } },
      "get a channel",
    );
    assert.match(error.message, /NotFound/);
    assert.match(error.message, /Check the team, channel, chat, or message ID/);
  });

  it("collects list pages up to limit", async () => {
    mockFetch([
      {
        body: { value: [{ id: "1" }], "@odata.nextLink": "https://graph.microsoft.com/v1.0/next" },
      },
      { body: { value: [{ id: "2" }, { id: "3" }] } },
    ]);
    const items = await callGraphList(
      "token",
      { method: "GET", path: "/me/chats", action: "list chats" },
      2,
      options,
    );
    assert.deepEqual(items, [{ id: "1" }, { id: "2" }]);
  });
});
