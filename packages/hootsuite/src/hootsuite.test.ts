// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { hootsuiteConfig, OPERATIONS_OF, RESOURCES } from "./config";
import { hootsuiteOAuth2 } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const oauth: Cred = { type: "hootsuite.oauth2", data: { accessToken: "tok" } };

const definition: NodeDefinition = (() => {
  const found = nodes.find((entry) => entry.type === "hootsuite.api");
  if (!found) throw new Error("no node");
  return found;
})();

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number };

/** Answers the calls in order. A string body is sent as it is. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? {};
    const body =
      typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body ?? { data: {} });
    return new Response(answer.status === 204 ? null : body, { status: answer.status ?? 200 });
  });
  return calls;
}

const header = (call: Call | undefined, name: string) =>
  (call?.init.headers as Record<string, string> | undefined)?.[name];
const sent = (call: Call | undefined) => JSON.parse(String(call?.init.body)) as unknown;

const run = async (
  config: Record<string, unknown>,
  input: unknown = null,
  credential: Cred = oauth,
) =>
  await definition.run({
    config: definition.config.parse(config),
    input,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);

afterEach(() => mock.restoreAll());

const HOST = "https://platform.hootsuite.com";

type Case = {
  config: Record<string, unknown>;
  method: string;
  url: string;
  body?: unknown;
};

const cases: Case[] = [
  { config: { resource: "me", operation: "get" }, method: "GET", url: "/v1/me" },
  {
    config: { resource: "me", operation: "getOrganizations" },
    method: "GET",
    url: "/v1/me/organizations",
  },
  {
    config: { resource: "me", operation: "getSocialProfiles" },
    method: "GET",
    url: "/v1/me/socialProfiles",
  },
  {
    config: { resource: "me", operation: "getAdAccounts", organizationId: "9" },
    method: "GET",
    url: "/v1/me/adAccounts?organization_id=9",
  },
  {
    config: {
      resource: "message",
      operation: "schedule",
      text: "Hi",
      socialProfileIds: "1, 2",
      scheduledSendTime: "2030-01-01T10:00:00Z",
      mediaIds: "m1",
      mediaUrls: "https://ow.ly/i/a.png",
      webhookUrls: "https://example.com/h",
      tags: "a,b",
      emailNotification: true,
      latitude: 1.5,
      longitude: 2.5,
      facebookVideoTitle: "T",
      facebookVideoCategory: "MUSIC",
      targeting: '{"facebookPage":{"ageMin":18}}',
      privacy: '{"facebook":{"visibility":["everyone"]}}',
      extendedInfo:
        '[{"socialProfileType":"PINTEREST","socialProfileId":"1","data":{"boardId":"2"}}]',
    },
    method: "POST",
    url: "/v1/messages",
    body: {
      text: "Hi",
      socialProfileIds: ["1", "2"],
      scheduledSendTime: "2030-01-01T10:00:00Z",
      webhookUrls: ["https://example.com/h"],
      tags: ["a", "b"],
      targeting: { facebookPage: { ageMin: 18 } },
      privacy: { facebook: { visibility: ["everyone"] } },
      location: { latitude: 1.5, longitude: 2.5 },
      emailNotification: true,
      mediaUrls: [{ url: "https://ow.ly/i/a.png" }],
      media: [{ id: "m1", videoOptions: { facebook: { title: "T", category: "MUSIC" } } }],
      extendedInfo: [
        { socialProfileType: "PINTEREST", socialProfileId: "1", data: { boardId: "2" } },
      ],
    },
  },
  {
    config: { resource: "message", operation: "get", messageId: "5" },
    method: "GET",
    url: "/v1/messages/5",
  },
  {
    config: {
      resource: "message",
      operation: "getAll",
      startTime: "2030-01-01T00:00:00Z",
      endTime: "2030-01-10T00:00:00Z",
      state: "SCHEDULED",
      socialProfileIds: "1,2",
      includeUnscheduledReviewMsgs: true,
    },
    method: "GET",
    url: "/v1/messages?startTime=2030-01-01T00%3A00%3A00Z&endTime=2030-01-10T00%3A00%3A00Z&state=SCHEDULED&socialProfileIds=1%2C2&includeUnscheduledReviewMsgs=true&limit=50",
  },
  {
    config: { resource: "message", operation: "delete", messageId: "5" },
    method: "DELETE",
    url: "/v1/messages/5",
  },
  {
    config: {
      resource: "message",
      operation: "approve",
      messageId: "5",
      sequenceNumber: 2,
      reviewerType: "MEMBER",
    },
    method: "POST",
    url: "/v1/messages/5/approve",
    body: { sequenceNumber: 2, reviewerType: "MEMBER" },
  },
  {
    config: {
      resource: "message",
      operation: "reject",
      messageId: "5",
      sequenceNumber: 2,
      reason: "No",
    },
    method: "POST",
    url: "/v1/messages/5/reject",
    body: { reason: "No", sequenceNumber: 2 },
  },
  {
    config: { resource: "message", operation: "getHistory", messageId: "5" },
    method: "GET",
    url: "/v1/messages/5/history",
  },
  {
    config: { resource: "comment", operation: "get", commentId: "c1" },
    method: "GET",
    url: "/v1/comments/c1",
  },
  {
    config: { resource: "comment", operation: "approve", commentId: "c1", sequenceNumber: 1 },
    method: "POST",
    url: "/v1/comments/c1/approve",
    body: { sequenceNumber: 1 },
  },
  {
    config: {
      resource: "comment",
      operation: "reject",
      commentId: "c1",
      sequenceNumber: 1,
      reason: "Bad",
      reviewerType: "EXTERNAL",
    },
    method: "POST",
    url: "/v1/comments/c1/reject",
    body: { reason: "Bad", sequenceNumber: 1, reviewerType: "EXTERNAL" },
  },
  {
    config: {
      resource: "media",
      operation: "createUploadUrl",
      sizeBytes: 10,
      mimeType: "image/png",
    },
    method: "POST",
    url: "/v1/media",
    body: { sizeBytes: 10, mimeType: "image/png" },
  },
  {
    config: { resource: "media", operation: "get", mediaId: "a/b=" },
    method: "GET",
    url: "/v1/media/a%2Fb%3D",
  },
  {
    config: { resource: "socialProfile", operation: "getAll" },
    method: "GET",
    url: "/v1/socialProfiles",
  },
  {
    config: { resource: "socialProfile", operation: "get", socialProfileId: "7" },
    method: "GET",
    url: "/v1/socialProfiles/7",
  },
  {
    config: { resource: "socialProfile", operation: "getTeams", socialProfileId: "7" },
    method: "GET",
    url: "/v1/socialProfiles/7/teams",
  },
  {
    config: { resource: "member", operation: "get", memberId: "3" },
    method: "GET",
    url: "/v1/members/3",
  },
  {
    config: {
      resource: "member",
      operation: "create",
      organizationIds: "1, 2",
      email: "a@b.co",
      fullName: "A B",
      companyName: "Co",
      bio: "Bio",
      timezone: "UTC",
      language: "fr",
    },
    method: "POST",
    url: "/v1/members",
    body: {
      organizationIds: [1, 2],
      email: "a@b.co",
      fullName: "A B",
      companyName: "Co",
      bio: "Bio",
      timezone: "UTC",
      language: "fr",
    },
  },
  {
    config: { resource: "member", operation: "getOrganizations", memberId: "3" },
    method: "GET",
    url: "/v1/members/3/organizations",
  },
  {
    config: { resource: "organization", operation: "getMembers", organizationId: "9" },
    method: "GET",
    url: "/v1/organizations/9/members",
  },
  {
    config: {
      resource: "organization",
      operation: "removeMember",
      organizationId: "9",
      memberId: "3",
    },
    method: "DELETE",
    url: "/v1/organizations/9/members/3",
  },
  {
    config: {
      resource: "organization",
      operation: "getMemberPermissions",
      organizationId: "9",
      memberId: "3",
    },
    method: "GET",
    url: "/v1/organizations/9/members/3/permissions",
  },
  {
    config: {
      resource: "organization",
      operation: "getMemberTeams",
      organizationId: "9",
      memberId: "3",
    },
    method: "GET",
    url: "/v1/organizations/9/members/3/teams",
  },
  {
    config: {
      resource: "organization",
      operation: "getMemberSocialProfiles",
      organizationId: "9",
      memberId: "3",
    },
    method: "GET",
    url: "/v1/organizations/9/members/3/socialProfiles",
  },
  {
    config: {
      resource: "organization",
      operation: "getMemberSocialProfilePermissions",
      organizationId: "9",
      memberId: "3",
      socialProfileId: "7",
    },
    method: "GET",
    url: "/v1/organizations/9/members/3/socialProfiles/7/permissions",
  },
  {
    config: { resource: "team", operation: "get", teamId: "4" },
    method: "GET",
    url: "/v1/teams/4",
  },
  {
    config: { resource: "team", operation: "getAll", organizationId: "9" },
    method: "GET",
    url: "/v1/organizations/9/teams",
  },
  {
    config: { resource: "team", operation: "create", organizationId: "9", teamName: "Ops" },
    method: "POST",
    url: "/v1/organizations/9/teams",
    body: { teamName: "Ops" },
  },
  {
    config: {
      resource: "team",
      operation: "addMember",
      organizationId: "9",
      teamId: "4",
      memberId: "3",
    },
    method: "POST",
    url: "/v1/organizations/9/teams/4/members/3",
  },
  {
    config: { resource: "team", operation: "getMembers", organizationId: "9", teamId: "4" },
    method: "GET",
    url: "/v1/organizations/9/teams/4/members",
  },
  {
    config: {
      resource: "team",
      operation: "getMemberPermissions",
      organizationId: "9",
      teamId: "4",
      memberId: "3",
    },
    method: "GET",
    url: "/v1/organizations/9/teams/4/members/3/permissions",
  },
  {
    config: { resource: "team", operation: "getSocialProfiles", organizationId: "9", teamId: "4" },
    method: "GET",
    url: "/v1/organizations/9/teams/4/socialProfiles",
  },
  {
    config: {
      resource: "scimUser",
      operation: "create",
      userName: "a@b.co",
      displayName: "A",
      givenName: "A",
      familyName: "B",
      scimEmail: "a@b.co",
      scimTitle: "Lead",
      timezone: "UTC",
      language: "en",
      groupIds: "g1",
      active: false,
    },
    method: "POST",
    url: "/scim/v2/Users",
    body: {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
      userName: "a@b.co",
      name: { givenName: "A", familyName: "B" },
      emails: [{ primary: true, value: "a@b.co", type: "work" }],
      displayName: "A",
      timezone: "UTC",
      preferredLanguage: "en",
      title: "Lead",
      groups: [{ value: "g1" }],
      active: false,
    },
  },
  {
    config: { resource: "scimUser", operation: "get", memberId: "3" },
    method: "GET",
    url: "/scim/v2/Users/3",
  },
  {
    config: {
      resource: "scimUser",
      operation: "replace",
      memberId: "3",
      userName: "u",
      displayName: "D",
    },
    method: "PUT",
    url: "/scim/v2/Users/3",
    body: {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
      userName: "u",
      displayName: "D",
      active: true,
    },
  },
  {
    config: {
      resource: "scimUser",
      operation: "update",
      memberId: "3",
      patchOperations: '[{"op":"replace","path":"active","value":false}]',
    },
    method: "PATCH",
    url: "/scim/v2/Users/3",
    body: {
      schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
      Operations: [{ op: "replace", path: "active", value: false }],
    },
  },
  {
    config: { resource: "scimGroup", operation: "create", displayName: "G", memberIds: "1,2" },
    method: "POST",
    url: "/scim/v2/Groups",
    body: {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
      displayName: "G",
      members: [{ value: "1" }, { value: "2" }],
    },
  },
  {
    config: { resource: "scimGroup", operation: "get", groupId: "g" },
    method: "GET",
    url: "/scim/v2/Groups/g",
  },
  {
    config: { resource: "scimGroup", operation: "replace", groupId: "g", displayName: "G2" },
    method: "PUT",
    url: "/scim/v2/Groups/g",
    body: { schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"], displayName: "G2" },
  },
  {
    config: {
      resource: "scimGroup",
      operation: "update",
      groupId: "g",
      patchOperations: '[{"op":"add","value":{"members":[{"value":"1"}]}}]',
    },
    method: "PATCH",
    url: "/scim/v2/Groups/g",
    body: {
      schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
      Operations: [{ op: "add", value: { members: [{ value: "1" }] } }],
    },
  },
  {
    config: { resource: "scimResourceType", operation: "getAll" },
    method: "GET",
    url: "/scim/v2/ResourceTypes",
  },
];

describe("hootsuite config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      hootsuiteConfig.safeParse({ resource: "team", operation: "schedule" }).success,
      false,
    );
    assert.equal(
      hootsuiteConfig.safeParse({ resource: "message", operation: "schedule" }).success,
      true,
    );
  });

  it("has a test for every operation except the upload and the lists", () => {
    const tested = new Set(cases.map((c) => `${c.config.resource}.${c.config.operation}`));
    const lists = ["scimUser.getAll", "scimGroup.getAll", "media.upload"];
    for (const resource of RESOURCES) {
      for (const operation of OPERATIONS_OF[resource]) {
        const key = `${resource}.${operation}`;
        assert.ok(tested.has(key) || lists.includes(key), `no test for ${key}`);
      }
    }
  });

  it("needs the IDs of an operation", () => {
    const parse = (c: Record<string, unknown>) => buildRequest(hootsuiteConfig.parse(c));
    assert.throws(() => parse({ resource: "message", operation: "get" }), /messageId/);
    assert.throws(
      () => parse({ resource: "message", operation: "schedule", text: "x" }),
      /socialProfileIds/,
    );
    assert.throws(
      () => parse({ resource: "message", operation: "reject", messageId: "1", sequenceNumber: 1 }),
      /reason/,
    );
    assert.throws(
      () => parse({ resource: "message", operation: "getAll", startTime: "x" }),
      /endTime/,
    );
    assert.throws(
      () =>
        parse({
          resource: "message",
          operation: "schedule",
          socialProfileIds: "1",
          targeting: "[]",
        }),
      /JSON object/,
    );
  });

  it("builds the OAuth2 settings", () => {
    assert.deepEqual(hootsuiteOAuth2({}), {
      authUrl: "https://platform.hootsuite.com/oauth2/auth",
      tokenUrl: "https://platform.hootsuite.com/oauth2/token",
      scopes: ["offline"],
      authentication: "header",
    });
    assert.deepEqual(hootsuiteOAuth2({ scope: "offline analytics:read" }).scopes, [
      "offline",
      "analytics:read",
    ]);
    const credential = credentialTypes[0];
    assert.equal(credential?.type, "hootsuite.oauth2");
    assert.ok(credential?.oauth2);
  });
});

describe("hootsuite node", () => {
  for (const c of cases) {
    it(`${c.config.resource}.${c.config.operation}: ${c.method} ${c.url}`, async () => {
      const calls = mockFetch([
        {
          body: {
            data:
              c.config.operation === "getAll" && c.config.resource === "message" ? [] : { id: "x" },
          },
        },
      ]);
      await run(c.config);
      assert.equal(calls.length, 1);
      assert.equal(calls[0]?.init.method, c.method);
      assert.equal(calls[0]?.url, `${HOST}${c.url}`);
      assert.equal(header(calls[0], "authorization"), "Bearer tok");
      if (c.body === undefined) {
        assert.equal(calls[0]?.init.body, undefined);
      } else {
        assert.equal(header(calls[0], "content-type"), "application/json;charset=utf-8");
        assert.deepEqual(sent(calls[0]), c.body);
      }
    });
  }

  it("unwraps data and gives success for an empty answer", async () => {
    mockFetch([{ body: { data: { id: "m1" } } }, { body: "" }]);
    assert.deepEqual(await run({ resource: "message", operation: "get", messageId: "1" }), {
      port: "out",
      data: { id: "m1" },
    });
    assert.deepEqual(await run({ resource: "message", operation: "delete", messageId: "1" }), {
      port: "out",
      data: { success: true },
    });
  });

  it("returns data and errors when a schedule works for some profiles", async () => {
    const errors = [{ code: 1, message: "bad" }];
    mockFetch([{ body: { data: [{ id: "1" }], errors } }]);
    const out = await run({ resource: "message", operation: "schedule", socialProfileIds: "1,2" });
    assert.deepEqual(out, { port: "out", data: { data: [{ id: "1" }], errors } });
  });

  it("fails with the error of Hootsuite", async () => {
    mockFetch([
      { status: 400, body: { errors: [{ code: 4000, message: "Schema validation failed" }] } },
    ]);
    await assert.rejects(
      run({ resource: "me", operation: "get" }),
      /\(400\): Schema validation failed \(code 4000\)/,
    );
    mockFetch([{ status: 429, body: {} }]);
    await assert.rejects(run({ resource: "me", operation: "get" }), /rate limit/);
  });

  it("needs a connected credential", async () => {
    await assert.rejects(
      run({ resource: "me", operation: "get" }, null, { type: "x", data: {} }),
      /needs a Hootsuite/,
    );
    await assert.rejects(
      run({ resource: "me", operation: "get" }, null, { type: "hootsuite.oauth2", data: {} }),
      /not connected/,
    );
  });

  it("follows the cursor of a list of messages", async () => {
    const calls = mockFetch([
      { body: { data: [{ id: "1" }, { id: "2" }], metadata: { cursor: { next: "c2" } } } },
      { body: { data: [{ id: "3" }], metadata: { cursor: { next: null } } } },
    ]);
    const out = await run({
      resource: "message",
      operation: "getAll",
      startTime: "a",
      endTime: "b",
      returnAll: true,
    });
    assert.deepEqual(out, { port: "out", data: [{ id: "1" }, { id: "2" }, { id: "3" }] });
    assert.match(calls[0]?.url ?? "", /limit=100/);
    assert.doesNotMatch(calls[0]?.url ?? "", /cursor=/);
    assert.match(calls[1]?.url ?? "", /cursor=c2/);
  });

  it("cuts a list at the limit", async () => {
    mockFetch([{ body: { data: [{ id: "1" }, { id: "2" }], metadata: {} } }]);
    const out = await run({
      resource: "message",
      operation: "getAll",
      startTime: "a",
      endTime: "b",
      limit: 1,
    });
    assert.deepEqual(out, { port: "out", data: [{ id: "1" }] });
  });

  it("pages SCIM lists with startIndex and count", async () => {
    const calls = mockFetch([
      { body: { totalResults: 3, Resources: [{ id: "1" }, { id: "2" }] } },
      { body: { totalResults: 3, Resources: [{ id: "3" }] } },
    ]);
    const out = await run({
      resource: "scimUser",
      operation: "getAll",
      scimFilter: 'userName eq "a"',
      returnAll: true,
    });
    assert.deepEqual(out, { port: "out", data: [{ id: "1" }, { id: "2" }, { id: "3" }] });
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(
      calls[0]?.url,
      `${HOST}/scim/v2/Users?filter=userName+eq+%22a%22&count=100&startIndex=1`,
    );
    assert.match(calls[1]?.url ?? "", /startIndex=3/);
  });

  it("lists SCIM groups", async () => {
    const calls = mockFetch([{ body: { totalResults: 1, Resources: [{ id: "g" }] } }]);
    const out = await run({ resource: "scimGroup", operation: "getAll" });
    assert.deepEqual(out, { port: "out", data: [{ id: "g" }] });
    assert.equal(calls[0]?.url, `${HOST}/scim/v2/Groups?count=50&startIndex=1`);
  });
});

describe("hootsuite media upload", () => {
  const binary = {
    binary: {
      data: {
        data: Buffer.from("hello").toString("base64"),
        mimeType: "image/png",
        fileName: "a.png",
      },
    },
  };
  const upload = {
    id: "m1",
    uploadUrl: "https://s3.example.com/up?sig=1",
    uploadUrlDurationSeconds: 1799,
  };

  it("creates the URL, uploads the bytes, and polls until ready", async () => {
    const calls = mockFetch([
      { body: { data: upload } },
      { body: "" },
      { body: { data: { id: "m1", state: "QUEUED" } } },
      { body: { data: { id: "m1", state: "READY" } } },
    ]);
    const out = await run({ resource: "media", operation: "upload", pollIntervalMs: 0 }, binary);
    assert.deepEqual(out, { port: "out", data: { id: "m1", state: "READY" } });
    assert.equal(calls.length, 4);
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(calls[0]?.url, `${HOST}/v1/media`);
    assert.deepEqual(sent(calls[0]), { sizeBytes: 5, mimeType: "image/png" });
    assert.equal(header(calls[0], "authorization"), "Bearer tok");
    assert.equal(calls[1]?.init.method, "PUT");
    assert.equal(calls[1]?.url, upload.uploadUrl);
    assert.equal(header(calls[1], "content-type"), "image/png");
    assert.equal(header(calls[1], "authorization"), undefined);
    assert.equal(Buffer.from(calls[1]?.init.body as Uint8Array).toString(), "hello");
    assert.equal(calls[2]?.init.method, "GET");
    assert.equal(calls[2]?.url, `${HOST}/v1/media/m1`);
  });

  it("stops at once when the media state is not QUEUED or READY", async () => {
    const calls = mockFetch([
      { body: { data: upload } },
      { body: "" },
      { body: { data: { id: "m1", state: "ERROR" } } },
    ]);
    await assert.rejects(
      run({ resource: "media", operation: "upload", pollIntervalMs: 0 }, binary),
      /stopped with state "ERROR"/,
    );
    assert.equal(calls.length, 3);
  });

  it("can skip the wait", async () => {
    const calls = mockFetch([{ body: { data: upload } }, { body: "" }]);
    const out = await run(
      { resource: "media", operation: "upload", waitUntilReady: false },
      binary,
    );
    assert.deepEqual(out, { port: "out", data: { id: "m1", state: undefined } });
    assert.equal(calls.length, 2);
  });

  it("fails when the PUT fails or the input has no binary data", async () => {
    mockFetch([{ body: { data: upload } }, { status: 403, body: "" }]);
    await assert.rejects(
      run({ resource: "media", operation: "upload" }, binary),
      /upload of the media failed \(403\)/,
    );
    await assert.rejects(run({ resource: "media", operation: "upload" }, {}));
  });

  it("uploads the binary data of the input and attaches it to a message", async () => {
    const calls = mockFetch([
      { body: { data: upload } },
      { body: "" },
      { body: { data: { id: "m1", state: "READY" } } },
      { body: { data: [{ id: "msg1" }] } },
    ]);
    const out = await run(
      {
        resource: "message",
        operation: "schedule",
        text: "Hi",
        socialProfileIds: "1",
        mediaIds: "other",
        binaryPropertyName: "data",
        pollIntervalMs: 0,
      },
      binary,
    );
    assert.deepEqual(out, { port: "out", data: [{ id: "msg1" }] });
    assert.equal(calls[3]?.url, `${HOST}/v1/messages`);
    assert.deepEqual(sent(calls[3]), {
      text: "Hi",
      socialProfileIds: ["1"],
      media: [{ id: "other" }, { id: "m1" }],
    });
  });
});
