// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { bufferAccess } from "./api";
import { bufferConfig, OPERATIONS_OF, type Resource } from "./config";
import { bufferCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { buildRequest } from "./request";

const signal = new AbortController().signal;
type Cred = { type: string; data: Record<string, unknown> };
const cred: Cred = { type: "buffer.apiKey", data: { apiKey: "buf_secret" } };

const def = (): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === "buffer.api");
  if (!found) throw new Error("no node buffer.api");
  return found;
};

type Call = { url: string; init: RequestInit };

/** Answers the calls in order with a GraphQL answer. */
function mockFetch(answers: { body?: unknown; status?: number }[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? {};
    return new Response(JSON.stringify(answer.body ?? { data: {} }), {
      status: answer.status ?? 200,
    });
  });
  return calls;
}

const sent = (call: Call | undefined) =>
  JSON.parse(String(call?.init.body)) as { query: string; variables: Record<string, unknown> };

const run = async (config: Record<string, unknown>, credential: Cred = cred) => {
  const definition = def();
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

afterEach(() => mock.restoreAll());

const build = (config: Record<string, unknown>) => buildRequest(bufferConfig.parse(config));

describe("buffer package", () => {
  it("exports the node and the credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["buffer.api"],
    );
    assert.equal(credentialTypes[0]?.type, "buffer.apiKey");
  });

  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      bufferConfig.safeParse({ resource: "tag", operation: "publishNow" }).success,
      false,
    );
    assert.equal(
      bufferConfig.safeParse({ resource: "post", operation: "publishNow" }).success,
      true,
    );
  });

  it("reads the token and the address of the credential", () => {
    assert.deepEqual(bufferAccess(cred), {
      token: "buf_secret",
      baseUrl: "https://api.buffer.com",
    });
    assert.equal(
      bufferAccess({ type: "buffer.apiKey", data: { apiKey: "k", server: "http://x.test/" } })
        .baseUrl,
      "http://x.test",
    );
    assert.throws(() => bufferAccess(null), /needs a Buffer credential/);
    assert.throws(() => bufferAccess({ type: "buffer.apiKey", data: {} }), /apiKey/);
  });
});

type Case = {
  config: Record<string, unknown>;
  /** The root field of the GraphQL call. */
  field: string;
  kind: "query" | "mutation";
  variables: Record<string, unknown>;
};

const ORG = { organizationId: "org1" };

// One case for each operation of the node. The test below checks that none is missing.
const CASES: Case[] = [
  {
    config: { resource: "account", operation: "get" },
    field: "account",
    kind: "query",
    variables: {},
  },
  {
    config: { resource: "organization", operation: "getAll" },
    field: "organizations",
    kind: "query",
    variables: {},
  },
  {
    config: { resource: "organization", operation: "getConfiguration", ...ORG },
    field: "configuration",
    kind: "query",
    variables: { input: { organizationId: "org1" } },
  },
  {
    config: { resource: "channel", operation: "get", channelId: "c1" },
    field: "channel",
    kind: "query",
    variables: { input: { id: "c1" } },
  },
  {
    config: {
      resource: "channel",
      operation: "getAll",
      ...ORG,
      lockedFilter: "unlocked",
      product: "publish",
    },
    field: "channels",
    kind: "query",
    variables: {
      input: { organizationId: "org1", filter: { isLocked: false, product: "publish" } },
    },
  },
  {
    config: {
      resource: "channel",
      operation: "getDailyPostingLimits",
      channelIds: "c1, c2",
      dueAt: "2026-12-01T10:00:00Z",
    },
    field: "dailyPostingLimits",
    kind: "query",
    variables: { input: { channelIds: ["c1", "c2"], date: "2026-12-01T10:00:00Z" } },
  },
  {
    config: {
      resource: "channel",
      operation: "shortenLink",
      channelId: "c1",
      url: "https://a.test",
    },
    field: "shortenLink",
    kind: "mutation",
    variables: { input: { channelId: "c1", url: "https://a.test" } },
  },
  {
    config: { resource: "post", operation: "create", channelId: "c1", text: "Hi" },
    field: "createPost",
    kind: "mutation",
    variables: {
      input: { channelId: "c1", text: "Hi", mode: "addToQueue", schedulingType: "automatic" },
    },
  },
  {
    config: { resource: "post", operation: "get", postId: "p1" },
    field: "post",
    kind: "query",
    variables: { input: { id: "p1" } },
  },
  {
    config: {
      resource: "post",
      operation: "getAll",
      ...ORG,
      channelIds: "c1",
      statuses: "scheduled,sent",
      startDate: "2026-01-01T00:00:00Z",
      sortField: "dueAt",
      sortDirection: "asc",
    },
    field: "posts",
    kind: "query",
    variables: {
      input: {
        organizationId: "org1",
        filter: {
          channelIds: ["c1"],
          status: ["scheduled", "sent"],
          startDate: "2026-01-01T00:00:00Z",
        },
        sort: [{ field: "dueAt", direction: "asc" }],
      },
    },
  },
  {
    config: { resource: "post", operation: "update", postId: "p1", text: "New", mode: "shareNext" },
    field: "editPost",
    kind: "mutation",
    variables: { input: { id: "p1", text: "New", mode: "shareNext" } },
  },
  {
    config: { resource: "post", operation: "delete", postId: "p1" },
    field: "deletePost",
    kind: "mutation",
    variables: { input: { id: "p1" } },
  },
  {
    config: { resource: "post", operation: "publishNow", postId: "p1" },
    field: "publishPostNow",
    kind: "mutation",
    variables: { input: { id: "p1" } },
  },
  {
    config: { resource: "post", operation: "moveInQueue", postId: "p1", position: "bottom" },
    field: "movePostInQueue",
    kind: "mutation",
    variables: { input: { id: "p1", position: "bottom" } },
  },
  {
    config: {
      resource: "post",
      operation: "getAggregatedMetrics",
      ...ORG,
      startDate: "2026-01-01T00:00:00Z",
      endDate: "2026-01-31T00:00:00Z",
      tagIds: "t1",
    },
    field: "aggregatedPostMetrics",
    kind: "query",
    variables: {
      input: {
        organizationId: "org1",
        startDateTime: "2026-01-01T00:00:00Z",
        endDateTime: "2026-01-31T00:00:00Z",
        tags: { in: ["t1"] },
      },
    },
  },
  {
    config: {
      resource: "idea",
      operation: "create",
      ...ORG,
      title: "T",
      text: "X",
      services: "instagram",
    },
    field: "createIdea",
    kind: "mutation",
    variables: {
      input: {
        organizationId: "org1",
        content: { title: "T", text: "X", services: ["instagram"] },
      },
    },
  },
  {
    config: { resource: "idea", operation: "getAll", ...ORG, groupMembership: "ungrouped" },
    field: "ideas",
    kind: "query",
    variables: { input: { organizationId: "org1", groupFilter: { membership: "ungrouped" } } },
  },
  {
    config: { resource: "idea", operation: "getGroups", ...ORG },
    field: "ideaGroups",
    kind: "query",
    variables: { input: { organizationId: "org1" } },
  },
  {
    config: { resource: "tag", operation: "create", ...ORG, name: "Sale", color: "#F523F1" },
    field: "createTag",
    kind: "mutation",
    variables: { input: { organizationId: "org1", tag: { name: "Sale", color: "#F523F1" } } },
  },
  {
    config: { resource: "tag", operation: "get", tagId: "t1" },
    field: "tag",
    kind: "query",
    variables: { input: { id: "t1" } },
  },
  {
    config: { resource: "tag", operation: "getAll", ...ORG, lockedFilter: "locked" },
    field: "tagsV2",
    kind: "query",
    variables: { input: { organizationId: "org1", filter: { isLocked: true } } },
  },
  {
    config: { resource: "tag", operation: "update", tagId: "t1", name: "N", color: "#000000" },
    field: "updateTag",
    kind: "mutation",
    variables: { input: { id: "t1", tag: { name: "N", color: "#000000" } } },
  },
  {
    config: { resource: "tag", operation: "delete", tagId: "t1" },
    field: "deleteTag",
    kind: "mutation",
    variables: { input: { id: "t1" } },
  },
  {
    config: {
      resource: "contentItem",
      operation: "create",
      ...ORG,
      title: "Launch",
      posts: '[{"channelId":"c1","text":"A","schedulingType":"automatic","mode":"addToQueue"}]',
    },
    field: "createContentItem",
    kind: "mutation",
    variables: {
      input: {
        organizationId: "org1",
        title: "Launch",
        posts: [{ channelId: "c1", text: "A", schedulingType: "automatic", mode: "addToQueue" }],
      },
    },
  },
  {
    config: { resource: "contentItem", operation: "createDraft", ...ORG, text: "Draft" },
    field: "createContentItemDraft",
    kind: "mutation",
    variables: {
      input: { organizationId: "org1", draft: { text: "Draft", aiAssisted: false, assets: [] } },
    },
  },
  {
    config: { resource: "contentItem", operation: "get", contentItemId: "ci1" },
    field: "contentItem",
    kind: "query",
    variables: { input: { id: "ci1" } },
  },
  {
    config: { resource: "contentItem", operation: "getAll", ...ORG, contentStatus: "draftContent" },
    field: "contentItems",
    kind: "query",
    variables: {
      input: {
        organizationId: "org1",
        filter: { contentStatus: "draftContent" },
        sort: [{ field: "createdAt", direction: "desc" }],
      },
    },
  },
  {
    config: { resource: "contentItem", operation: "update", contentItemId: "ci1", title: "New" },
    field: "updateContentItem",
    kind: "mutation",
    variables: { input: { id: "ci1", title: "New" } },
  },
  {
    config: {
      resource: "contentItem",
      operation: "updateDraft",
      contentItemId: "ci1",
      text: "Draft 2",
      imageUrls: "https://a.test/1.jpg\nhttps://a.test/2.jpg",
    },
    field: "updateContentItemDraft",
    kind: "mutation",
    variables: {
      input: {
        id: "ci1",
        draft: {
          text: "Draft 2",
          aiAssisted: false,
          assets: [
            { image: { url: "https://a.test/1.jpg" } },
            { image: { url: "https://a.test/2.jpg" } },
          ],
        },
      },
    },
  },
  {
    config: {
      resource: "contentItem",
      operation: "promoteDraft",
      contentItemId: "ci1",
      posts: '[{"channelId":"c1"}]',
    },
    field: "promoteContentItemDraftToPosts",
    kind: "mutation",
    variables: { input: { id: "ci1", posts: [{ channelId: "c1" }] } },
  },
  {
    config: { resource: "contentItem", operation: "delete", contentItemId: "ci1" },
    field: "deleteContentItem",
    kind: "mutation",
    variables: { input: { id: "ci1" } },
  },
  {
    config: { resource: "contentItem", operation: "addPost", contentItemId: "ci1", postId: "p1" },
    field: "addPostToContentItem",
    kind: "mutation",
    variables: { input: { id: "ci1", postId: "p1" } },
  },
  {
    config: {
      resource: "contentItem",
      operation: "removePost",
      contentItemId: "ci1",
      postId: "p1",
    },
    field: "removePostFromContentItem",
    kind: "mutation",
    variables: { input: { id: "ci1", postId: "p1" } },
  },
  {
    config: { resource: "note", operation: "create", postId: "p1", text: "Look" },
    field: "createCollaborationNote",
    kind: "mutation",
    variables: { input: { subject: { postId: "p1" }, text: "Look" } },
  },
  {
    config: { resource: "note", operation: "getAll", contentItemId: "ci1" },
    field: "collaborationNotes",
    kind: "query",
    variables: { input: { subject: { contentItemId: "ci1" } } },
  },
  {
    config: { resource: "note", operation: "update", noteId: "n1", text: "Edit" },
    field: "updateCollaborationNote",
    kind: "mutation",
    variables: { input: { noteId: "n1", text: "Edit" } },
  },
  {
    config: { resource: "note", operation: "delete", noteId: "n1" },
    field: "deleteCollaborationNote",
    kind: "mutation",
    variables: { input: { noteId: "n1" } },
  },
  {
    config: { resource: "teamMember", operation: "getAll", ...ORG, search: "ann" },
    field: "selectableTeamMembers",
    kind: "query",
    variables: { input: { scope: { organizationId: "org1" }, search: "ann" } },
  },
  {
    config: { resource: "snippet", operation: "create", ...ORG, name: "Tags", text: "#a #b" },
    field: "createSnippet",
    kind: "mutation",
    variables: { input: { organizationId: "org1", name: "Tags", text: "#a #b" } },
  },
  {
    config: { resource: "snippet", operation: "getAll", ...ORG },
    field: "snippets",
    kind: "query",
    variables: { input: { organizationId: "org1" } },
  },
  {
    config: {
      resource: "snippet",
      operation: "update",
      ...ORG,
      snippetId: "s1",
      name: "N",
      text: "#c",
    },
    field: "updateSnippet",
    kind: "mutation",
    variables: { input: { id: "s1", organizationId: "org1", name: "N", text: "#c" } },
  },
  {
    config: { resource: "snippet", operation: "delete", ...ORG, snippetId: "s1" },
    field: "deleteSnippet",
    kind: "mutation",
    variables: { input: { id: "s1", organizationId: "org1" } },
  },
  {
    config: {
      resource: "template",
      operation: "create",
      ...ORG,
      title: "T",
      body: "Hi {{name}}",
      description: "D",
      visibility: "internal",
    },
    field: "createPostTemplate",
    kind: "mutation",
    variables: {
      input: {
        organizationId: "org1",
        title: "T",
        body: "Hi {{name}}",
        description: "D",
        visibility: "internal",
      },
    },
  },
  {
    config: { resource: "template", operation: "get", templateId: "tp1" },
    field: "postTemplate",
    kind: "query",
    variables: { input: { id: "tp1" } },
  },
  {
    config: { resource: "template", operation: "getAll", ...ORG, visibility: "private" },
    field: "postTemplates",
    kind: "query",
    variables: { input: { organizationId: "org1", filter: { visibility: "private" } } },
  },
  {
    config: { resource: "template", operation: "update", templateId: "tp1", title: "New" },
    field: "updatePostTemplate",
    kind: "mutation",
    variables: { input: { id: "tp1", title: "New" } },
  },
  {
    config: { resource: "template", operation: "delete", templateId: "tp1" },
    field: "deletePostTemplate",
    kind: "mutation",
    variables: { input: { id: "tp1" } },
  },
  {
    config: { resource: "asset", operation: "getAll", ...ORG, assetIds: "a1,a2" },
    field: "assets",
    kind: "query",
    variables: { input: { organizationId: "org1", ids: ["a1", "a2"] } },
  },
  {
    config: {
      resource: "pinterestBoard",
      operation: "create",
      channelId: "c1",
      name: "Board",
      description: "D",
    },
    field: "createPinterestBoard",
    kind: "mutation",
    variables: { input: { channelId: "c1", name: "Board", description: "D" } },
  },
  {
    config: { resource: "pinterestBoard", operation: "refresh", channelId: "c1" },
    field: "refreshPinterestBoards",
    kind: "mutation",
    variables: { input: { channelId: "c1" } },
  },
  {
    config: { resource: "instagramAudio", operation: "get", channelId: "c1", audioId: "au1" },
    field: "instagramAudio",
    kind: "query",
    variables: { input: { channelId: "c1", audioId: "au1" } },
  },
  {
    config: {
      resource: "instagramAudio",
      operation: "search",
      channelId: "c1",
      query: "jazz",
      audioType: "originalSound",
    },
    field: "searchInstagramAudio",
    kind: "query",
    variables: { input: { channelId: "c1", audioType: "originalSound", query: "jazz" } },
  },
  {
    config: { resource: "instagramAudio", operation: "getTrending", channelId: "c1" },
    field: "trendingInstagramAudio",
    kind: "query",
    variables: { input: { channelId: "c1", audioType: "music" } },
  },
  {
    config: { resource: "instagramAudio", operation: "getCatalog", channelId: "c1" },
    field: "instagramAudioCatalog",
    kind: "query",
    variables: { input: { channelId: "c1" } },
  },
  {
    config: {
      resource: "instagramAudio",
      operation: "searchCatalog",
      channelId: "c1",
      query: "pop",
    },
    field: "searchInstagramAudioCatalog",
    kind: "query",
    variables: { input: { channelId: "c1", query: "pop" } },
  },
];

describe("buffer requests", () => {
  it("has a case for each operation", () => {
    const covered = new Set(
      CASES.map((entry) => `${entry.config.resource}.${entry.config.operation}`),
    );
    const all = (Object.keys(OPERATIONS_OF) as Resource[]).flatMap((resource) =>
      OPERATIONS_OF[resource].map((operation) => `${resource}.${operation}`),
    );
    assert.deepEqual(
      all.filter((name) => !covered.has(name)),
      [],
    );
  });

  for (const entry of CASES) {
    const name = `${entry.config.resource}.${entry.config.operation}`;
    it(`builds ${name}`, () => {
      const request = build(entry.config);
      const root = entry.field === "organizations" ? "account" : entry.field;
      assert.match(request.query, new RegExp(`^${entry.kind}\\b`));
      assert.ok(request.query.includes(`${root}`), `query has ${root}`);
      assert.deepEqual(request.variables ?? {}, entry.variables);
      if (entry.kind === "mutation") {
        assert.match(request.query, /\.\.\. on MutationError/);
        assert.equal(request.typed, true);
      }
    });
  }

  it("sends a mutation of a post with schedule, assets, and metadata", () => {
    const request = build({
      resource: "post",
      operation: "create",
      channelId: "c1",
      text: "Hi",
      dueAt: "2026-12-01T10:00:00.000Z",
      imageUrls: "https://a.test/1.jpg, https://a.test/2.jpg",
      metadata: '{"instagram":{"type":"post","shouldShareToFeed":true}}',
      tagIds: "t1,t2",
      saveToDraft: true,
      additionalInput: '{"source":"zerodot"}',
    });
    assert.deepEqual(request.variables, {
      input: {
        channelId: "c1",
        text: "Hi",
        dueAt: "2026-12-01T10:00:00.000Z",
        mode: "customScheduled",
        schedulingType: "automatic",
        saveToDraft: true,
        assets: [
          { image: { url: "https://a.test/1.jpg" } },
          { image: { url: "https://a.test/2.jpg" } },
        ],
        metadata: { instagram: { type: "post", shouldShareToFeed: true } },
        tagIds: ["t1", "t2"],
        source: "zerodot",
      },
    });
    assert.match(request.query, /mutation \(\$input: CreatePostInput!\)/);
    assert.match(request.query, /\.\.\. on PostActionSuccess/);
  });

  it("uses the JSON assets before the URL fields, and keeps an empty list", () => {
    const request = build({
      resource: "post",
      operation: "update",
      postId: "p1",
      imageUrls: "https://a.test/1.jpg",
      assets: "[]",
    });
    assert.deepEqual(request.variables, { input: { id: "p1", assets: [] } });
  });

  it("builds a video post and an idea with images", () => {
    assert.deepEqual(
      build({
        resource: "post",
        operation: "create",
        channelId: "c",
        videoUrl: "https://a.test/v.mp4",
      }).variables,
      {
        input: {
          channelId: "c",
          mode: "addToQueue",
          schedulingType: "automatic",
          assets: [{ video: { url: "https://a.test/v.mp4" } }],
        },
      },
    );
    assert.deepEqual(
      build({
        resource: "idea",
        operation: "create",
        ...ORG,
        text: "x",
        groupId: "g1",
        imageUrls: "https://a.test/i.png",
      }).variables,
      {
        input: {
          organizationId: "org1",
          content: { text: "x", media: [{ url: "https://a.test/i.png", type: "image" }] },
          group: { groupId: "g1" },
        },
      },
    );
  });

  it("asks for the page variables of a list", () => {
    const request = build({ resource: "post", operation: "getAll", ...ORG });
    assert.equal(request.connection, true);
    assert.match(request.query, /\$first: Int, \$after: String, \$input: PostsInput!/);
    assert.match(request.query, /pageInfo \{ hasNextPage endCursor \}/);
  });

  it("uses a channel as the scope of team members", () => {
    assert.deepEqual(
      build({ resource: "teamMember", operation: "getAll", channelId: "c1" }).variables,
      {
        input: { scope: { channelId: "c1" } },
      },
    );
  });

  it("refuses a call with a missing value or bad JSON", () => {
    assert.throws(() => build({ resource: "post", operation: "get" }), /"postId" is needed/);
    assert.throws(
      () => build({ resource: "post", operation: "getAll" }),
      /"organizationId" is needed/,
    );
    assert.throws(
      () => build({ resource: "note", operation: "getAll" }),
      /postId or contentItemId/,
    );
    assert.throws(
      () => build({ resource: "post", operation: "create", channelId: "c", metadata: "{bad" }),
      /"metadata" must be valid JSON/,
    );
    assert.throws(
      () => build({ resource: "contentItem", operation: "create", ...ORG, posts: "{}" }),
      /"posts" must be a JSON array/,
    );
    assert.throws(
      () => build({ resource: "template", operation: "create", ...ORG, title: "T", body: "B" }),
      /"description" is needed/,
    );
  });
});

describe("buffer node", () => {
  it("sends a POST with the bearer key and the query", async () => {
    const calls = mockFetch([{ body: { data: { account: { id: "a1", email: "a@b.test" } } } }]);
    const result = await run({ resource: "account", operation: "get" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, "https://api.buffer.com");
    assert.equal(calls[0]?.init.method, "POST");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, "Bearer buf_secret");
    assert.equal(headers["content-type"], "application/json");
    assert.match(sent(calls[0]).query, /account \{/);
    assert.deepEqual(result, { port: "out", data: { id: "a1", email: "a@b.test" } });
  });

  it("uses the server of the credential", async () => {
    const calls = mockFetch([{ body: { data: { account: { id: "a1" } } } }]);
    await run(
      { resource: "account", operation: "get" },
      { type: "buffer.apiKey", data: { apiKey: "k", server: "http://test.local/graphql" } },
    );
    assert.equal(calls[0]?.url, "http://test.local/graphql");
  });

  it("gets the organizations of the account", async () => {
    mockFetch([{ body: { data: { account: { organizations: [{ id: "o1", name: "Org" }] } } } }]);
    const result = await run({ resource: "organization", operation: "getAll" });
    assert.deepEqual(result, { port: "out", data: [{ id: "o1", name: "Org" }] });
  });

  it("returns the post of a created post, with no type name", async () => {
    const calls = mockFetch([
      {
        body: {
          data: {
            createPost: { __typename: "PostActionSuccess", post: { id: "p1", text: "Hi" } },
          },
        },
      },
    ]);
    const result = await run({
      resource: "post",
      operation: "create",
      channelId: "c1",
      text: "Hi",
      mode: "customScheduled",
      dueAt: "2026-12-01T10:00:00Z",
    });
    assert.deepEqual(sent(calls[0]).variables, {
      input: {
        channelId: "c1",
        text: "Hi",
        dueAt: "2026-12-01T10:00:00Z",
        mode: "customScheduled",
        schedulingType: "automatic",
      },
    });
    assert.deepEqual(result, { port: "out", data: { id: "p1", text: "Hi" } });
  });

  it("turns a typed mutation error into an error", async () => {
    mockFetch([
      {
        body: {
          data: { createPost: { __typename: "InvalidInputError", message: "Text is required" } },
        },
      },
    ]);
    await assert.rejects(
      run({ resource: "post", operation: "create", channelId: "c1" }),
      /InvalidInputError.*Text is required/,
    );
  });

  it("reports the errors of a failure with a list", async () => {
    mockFetch([
      {
        body: {
          data: {
            deleteContentItem: {
              __typename: "DeleteContentItemFailure",
              message: "Cannot delete",
              errors: [{ __typename: "PostNotDeletableError", message: "Post is sending" }],
            },
          },
        },
      },
    ]);
    await assert.rejects(
      run({ resource: "contentItem", operation: "delete", contentItemId: "ci1" }),
      /Cannot delete; Post is sending/,
    );
  });

  it("answers success for a delete with no data", async () => {
    mockFetch([{ body: { data: { deleteContentItem: { __typename: "EmptySuccess" } } } }]);
    const result = await run({
      resource: "contentItem",
      operation: "delete",
      contentItemId: "ci1",
    });
    assert.deepEqual(result, { port: "out", data: { success: true } });
  });

  it("returns the idea of an idea response, or the idea itself", async () => {
    mockFetch([
      {
        body: {
          data: {
            createIdea: { __typename: "IdeaResponse", refreshIdeas: false, idea: { id: "i1" } },
          },
        },
      },
    ]);
    assert.deepEqual(await run({ resource: "idea", operation: "create", ...ORG, text: "x" }), {
      port: "out",
      data: { id: "i1" },
    });
    mockFetch([{ body: { data: { createIdea: { __typename: "Idea", id: "i2" } } } }]);
    assert.deepEqual(await run({ resource: "idea", operation: "create", ...ORG, text: "x" }), {
      port: "out",
      data: { id: "i2" },
    });
  });

  it("throws on top-level GraphQL errors and on HTTP errors", async () => {
    mockFetch([
      { body: { errors: [{ message: "Not found", extensions: { code: "NOT_FOUND" } }] } },
    ]);
    await assert.rejects(run({ resource: "post", operation: "get", postId: "x" }), /Not found/);
    mockFetch([{ status: 401, body: { errors: [{ message: "Unauthorized" }] } }]);
    await assert.rejects(
      run({ resource: "account", operation: "get" }),
      /\(401\).*Check the API key/,
    );
    mockFetch([{ status: 429, body: {} }]);
    await assert.rejects(run({ resource: "account", operation: "get" }), /rate limit/);
  });

  it("never puts the key in an error", async () => {
    mockFetch([{ status: 500, body: { errors: [{ message: "boom" }] } }]);
    await assert.rejects(run({ resource: "account", operation: "get" }), (error: Error) => {
      assert.ok(!error.message.includes("buf_secret"));
      return true;
    });
  });

  it("follows the cursors of a list until the limit", async () => {
    const page = (ids: string[], next: string | null) => ({
      body: {
        data: {
          posts: {
            edges: ids.map((id) => ({ cursor: id, node: { id } })),
            pageInfo: { hasNextPage: next !== null, endCursor: next },
          },
        },
      },
    });
    const calls = mockFetch([page(["p1", "p2"], "c2"), page(["p3"], null)]);
    const result = await run({ resource: "post", operation: "getAll", ...ORG, returnAll: true });
    assert.deepEqual(result, { port: "out", data: [{ id: "p1" }, { id: "p2" }, { id: "p3" }] });
    assert.equal(calls.length, 2);
    assert.deepEqual(sent(calls[0]).variables, {
      input: { organizationId: "org1" },
      first: 100,
      after: null,
    });
    assert.deepEqual(sent(calls[1]).variables, {
      input: { organizationId: "org1" },
      first: 100,
      after: "c2",
    });
  });

  it("stops at the limit", async () => {
    const calls = mockFetch([
      {
        body: {
          data: {
            tagsV2: {
              edges: [{ node: { id: "t1" } }, { node: { id: "t2" } }],
              pageInfo: { hasNextPage: true, endCursor: "x" },
            },
          },
        },
      },
    ]);
    const result = await run({ resource: "tag", operation: "getAll", ...ORG, limit: 2 });
    assert.deepEqual(result, { port: "out", data: [{ id: "t1" }, { id: "t2" }] });
    assert.equal(calls.length, 1);
    assert.equal(sent(calls[0]).variables.first, 2);
  });

  it("turns a refresh error of Instagram audio into an error", async () => {
    mockFetch([
      {
        body: {
          data: {
            instagramAudioCatalog: {
              __typename: "ChannelRefreshRequired",
              message: "Reconnect the channel",
              channelIds: ["c1"],
            },
          },
        },
      },
    ]);
    await assert.rejects(
      run({ resource: "instagramAudio", operation: "getCatalog", channelId: "c1" }),
      /Reconnect the channel/,
    );
  });

  it("returns the audio of Instagram audio", async () => {
    mockFetch([
      {
        body: {
          data: {
            trendingInstagramAudio: {
              __typename: "SearchInstagramAudioSuccess",
              audio: [{ id: "au1", title: "Song" }],
            },
          },
        },
      },
    ]);
    const result = await run({
      resource: "instagramAudio",
      operation: "getTrending",
      channelId: "c1",
    });
    assert.deepEqual(result, { port: "out", data: [{ id: "au1", title: "Song" }] });
  });
});

describe("buffer credential", () => {
  const test = (data: Record<string, unknown>) =>
    (bufferCredential.test ?? (async () => undefined))({ type: "buffer.apiKey", data } as never);

  it("checks the key with a read of the account", async () => {
    const calls = mockFetch([{ body: { data: { account: { id: "a1" } } } }]);
    await test({ apiKey: "buf_secret" });
    assert.equal(calls[0]?.url, "https://api.buffer.com");
    assert.equal(
      ((calls[0]?.init.headers ?? {}) as Record<string, string>).authorization,
      "Bearer buf_secret",
    );
    assert.match(sent(calls[0]).query, /account \{ id \}/);
  });

  it("refuses a key that Buffer does not accept", async () => {
    mockFetch([{ status: 401, body: {} }]);
    await assert.rejects(test({ apiKey: "bad" }), /did not accept/);
    mockFetch([{ body: { errors: [{ message: "Invalid token" }] } }]);
    await assert.rejects(test({ apiKey: "bad" }), /Invalid token/);
  });
});
