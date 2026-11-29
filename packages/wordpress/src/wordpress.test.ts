// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callWordPress, callWordPressList, siteUrlOf, urlOf, WordPressError } from "./api";
import { OPERATIONS_OF, RESOURCES, wordpressConfig } from "./config";
import { wordpressCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import { unwrap } from "./node";
import { buildRequest, contentDisposition, csv, uploadCall } from "./request";

const signal = new AbortController().signal;
const options = { signal, timeoutMs: 5_000 };
const access = { siteUrl: "https://example.com", username: "ada", applicationPassword: "pw pw" };
type Cred = { type: string; data: Record<string, unknown> };
const credential: Cred = {
  type: "wordpress.applicationPassword",
  data: { siteUrl: "https://example.com/", username: "ada", applicationPassword: "pw pw" },
};
const BASE = "https://example.com/wp-json/wp/v2";

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number; headers?: Record<string, string> };

/** Answers the calls in order. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: answer.headers,
    });
  });
  return calls;
}

const run = async (config: Record<string, unknown>) => {
  const definition = def("wordpress.api");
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

const build = (config: Record<string, unknown>) => buildRequest(wordpressConfig.parse(config));

afterEach(() => mock.restoreAll());

describe("wordpress config", () => {
  it("checks that the operation belongs to the resource", () => {
    assert.equal(
      wordpressConfig.safeParse({ resource: "settings", operation: "create" }).success,
      false,
    );
    assert.equal(
      wordpressConfig.safeParse({ resource: "settings", operation: "get" }).success,
      true,
    );
  });

  it("has a label and a hint for each option of each select", () => {
    const shape = wordpressConfig.shape as Record<string, { meta(): unknown }>;
    const options: Record<string, readonly string[]> = {
      resource: [...RESOURCES],
      operation: ["create", "get", "getAll", "update", "delete"],
      context: ["view", "embed", "edit"],
      pluginStatus: ["active", "inactive"],
      pluginCreateStatus: ["active", "inactive"],
      searchContext: ["view", "embed"],
      revisionParentType: ["post", "page", "block"],
    };
    for (const [key, values] of Object.entries(options)) {
      const meta = shape[key]?.meta() as {
        labels?: Record<string, string>;
        hints?: Record<string, string>;
      };
      for (const value of values) {
        assert.ok(meta.labels?.[value], `${key}.${value} label`);
        assert.ok(meta.hints?.[value], `${key}.${value} hint`);
      }
    }
  });

  it("has a label and a hint for each select inside a field group", () => {
    const groups = [
      "userFields",
      "postFields",
      "postFilters",
      "pageFields",
      "pageFilters",
      "userFilters",
      "termFilters",
      "commentFields",
      "commentFilters",
      "mediaFields",
      "mediaFilters",
      "blockFields",
      "blockFilters",
      "revisionFilters",
      "settingsFields",
      "searchFilters",
      "menuFields",
      "menuItemFields",
      "menuItemFilters",
      "applicationPasswordFields",
    ] as const;
    for (const group of groups) {
      const object = wordpressConfig.shape[group].unwrap() as unknown as {
        shape: Record<string, unknown>;
      };
      for (const [name, field] of Object.entries(object.shape)) {
        const inner = (
          field as { unwrap(): { options?: readonly string[]; meta(): unknown } }
        ).unwrap();
        if (!inner.options) continue;
        const meta = inner.meta() as {
          labels?: Record<string, string>;
          hints?: Record<string, string>;
        };
        for (const value of inner.options) {
          assert.ok(meta.labels?.[value], `${group}.${name}.${value} label`);
          assert.ok(meta.hints?.[value], `${group}.${name}.${value} hint`);
        }
      }
    }
  });

  it("lists every operation of every resource in the actions", () => {
    const actions = def("wordpress.api").actions ?? [];
    for (const resource of RESOURCES) {
      for (const operation of OPERATIONS_OF[resource]) {
        assert.ok(
          actions.some((a) => a.config.resource === resource && a.config.operation === operation),
          `${resource}.${operation}`,
        );
      }
    }
  });
});

describe("wordpress request: post and page", () => {
  it("creates a post with snake_case fields and drops empty values", () => {
    const { call } = build({
      operation: "create",
      postFields: {
        title: "Hello",
        content: "<p>Hi</p>",
        status: "publish",
        dateGmt: "2026-01-31T09:00:00",
        featuredMedia: "12",
        commentStatus: "closed",
        format: "aside",
        sticky: false,
        categories: "1, 2",
        tags: "",
        excerpt: "",
        meta: { color: "red" },
      },
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/posts");
    assert.deepEqual(call.body, {
      title: "Hello",
      content: "<p>Hi</p>",
      status: "publish",
      date_gmt: "2026-01-31T09:00:00",
      featured_media: 12,
      comment_status: "closed",
      format: "aside",
      sticky: false,
      categories: [1, 2],
      meta: { color: "red" },
    });
  });

  it("updates a post by ID and needs a field", () => {
    const { call } = build({
      operation: "update",
      id: "7",
      postFields: { status: "draft" },
    });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/posts/7");
    assert.deepEqual(call.body, { status: "draft" });
    assert.throws(() => build({ operation: "update", id: "7" }), /at least one field/);
    assert.throws(() => build({ operation: "update", postFields: { slug: "a" } }), /"id"/);
  });

  it("checks that an ID is safe for a path and for a body", () => {
    assert.throws(() => build({ operation: "get", id: "../users" }), /not an ID/);
    assert.throws(() => build({ operation: "get", id: "0" }), /not an ID/);
    assert.throws(
      () => build({ operation: "create", postFields: { categories: "1,x" } }),
      /not an ID/,
    );
  });

  it("gets with a context only when it is not view", () => {
    assert.deepEqual(build({ operation: "get", id: "3" }).call.query, {
      context: undefined,
      password: undefined,
    });
    assert.deepEqual(build({ operation: "get", id: "3", context: "edit" }).call.query, {
      context: "edit",
      password: undefined,
    });
  });

  it("deletes to the trash or for good", () => {
    assert.deepEqual(build({ operation: "delete", id: "3" }).call, {
      method: "DELETE",
      path: "/posts/3",
      query: { force: false },
    });
    assert.deepEqual(build({ operation: "delete", id: "3", force: true }).call.query, {
      force: true,
    });
  });

  it("lists with the official parameter names", () => {
    const { call, list } = build({
      operation: "getAll",
      postFilters: {
        search: "news",
        modifiedAfter: "2026-01-01T00:00:00",
        authorExclude: "4,5",
        order: "asc",
        orderby: "include_slugs",
        searchColumns: "post_title,post_excerpt",
        slug: "a, b",
        status: "draft,pending",
        taxRelation: "OR",
        categories: "1",
        categoriesExclude: "2",
        tagsExclude: "3",
        sticky: true,
        offset: 10,
      },
    });
    assert.equal(list, true);
    assert.equal(call.path, "/posts");
    assert.deepEqual(call.query, {
      context: undefined,
      search: "news",
      after: undefined,
      before: undefined,
      modified_after: "2026-01-01T00:00:00",
      modified_before: undefined,
      author: [],
      author_exclude: ["4", "5"],
      exclude: [],
      include: [],
      offset: 10,
      order: "asc",
      orderby: "include_slugs",
      search_columns: ["post_title", "post_excerpt"],
      slug: ["a", "b"],
      status: ["draft", "pending"],
      tax_relation: "OR",
      categories: ["1"],
      categories_exclude: ["2"],
      tags: [],
      tags_exclude: ["3"],
      sticky: true,
    });
  });

  it("creates a page with a parent and a menu order", () => {
    const { call } = build({
      resource: "page",
      operation: "create",
      pageFields: { title: "About", parent: "5", menuOrder: 2, template: "wide.php" },
    });
    assert.equal(call.path, "/pages");
    assert.deepEqual(call.body, { title: "About", parent: 5, menu_order: 2, template: "wide.php" });
    const list = build({
      resource: "page",
      operation: "getAll",
      pageFilters: { parent: "5", parentExclude: "6", menuOrder: 1, orderby: "menu_order" },
    });
    assert.equal(list.call.path, "/pages");
    assert.deepEqual(list.call.query?.parent, ["5"]);
    assert.deepEqual(list.call.query?.parent_exclude, ["6"]);
    assert.equal(list.call.query?.menu_order, 1);
    assert.equal(list.call.query?.orderby, "menu_order");
  });
});

describe("wordpress request: user, category, tag, comment", () => {
  it("creates a user with the needed fields", () => {
    const { call } = build({
      resource: "user",
      operation: "create",
      username: "ada",
      email: " ada@example.com ",
      password: "s3cret",
      userFields: { firstName: "Ada", roles: "editor, author", url: "https://ada.dev" },
    });
    assert.equal(call.path, "/users");
    assert.deepEqual(call.body, {
      username: "ada",
      email: "ada@example.com",
      password: "s3cret",
      first_name: "Ada",
      url: "https://ada.dev",
      roles: ["editor", "author"],
    });
    assert.throws(() => build({ resource: "user", operation: "create", username: "a" }), /"email"/);
  });

  it("gets and updates the user me", () => {
    assert.equal(build({ resource: "user", operation: "get", id: "me" }).call.path, "/users/me");
    const update = build({
      resource: "user",
      operation: "update",
      id: "me",
      userFields: { nickname: "ada" },
    });
    assert.equal(update.call.path, "/users/me");
    assert.deepEqual(update.call.body, { nickname: "ada" });
  });

  it("deletes a user with force and reassign", () => {
    const { call } = build({ resource: "user", operation: "delete", id: "9", reassign: "1" });
    assert.deepEqual(call, {
      method: "DELETE",
      path: "/users/9",
      query: { force: true, reassign: "1" },
    });
    assert.deepEqual(build({ resource: "user", operation: "delete", id: "9" }).call.query, {
      force: true,
      reassign: "false",
    });
    assert.throws(
      () => build({ resource: "user", operation: "delete", id: "9", reassign: "x" }),
      /not an ID/,
    );
  });

  it("lists users", () => {
    const { call } = build({
      resource: "user",
      operation: "getAll",
      userFilters: { roles: "editor", who: "authors", hasPublishedPosts: "true", orderby: "email" },
    });
    assert.equal(call.path, "/users");
    assert.deepEqual(call.query?.roles, ["editor"]);
    assert.equal(call.query?.who, "authors");
    assert.equal(call.query?.has_published_posts, true);
    assert.equal(call.query?.orderby, "email");
  });

  it("creates a category with a parent and a tag without one", () => {
    const category = build({
      resource: "category",
      operation: "create",
      name: " News ",
      termFields: { parent: "3", description: "d" },
    });
    assert.equal(category.call.path, "/categories");
    assert.deepEqual(category.call.body, { name: "News", description: "d", parent: 3 });
    const tag = build({
      resource: "tag",
      operation: "create",
      name: "x",
      termFields: { parent: "3", slug: "x" },
    });
    assert.equal(tag.call.path, "/tags");
    assert.deepEqual(tag.call.body, { name: "x", slug: "x" });
    assert.throws(() => build({ resource: "tag", operation: "create" }), /"name"/);
  });

  it("deletes a term for good, and lists terms", () => {
    assert.deepEqual(build({ resource: "tag", operation: "delete", id: "4" }).call, {
      method: "DELETE",
      path: "/tags/4",
      query: { force: true },
    });
    const { call } = build({
      resource: "category",
      operation: "getAll",
      termFilters: { hideEmpty: true, parent: "2", post: "8", orderby: "count", slug: "a,b" },
    });
    assert.equal(call.query?.hide_empty, true);
    assert.equal(call.query?.parent, "2");
    assert.equal(call.query?.post, "8");
    assert.deepEqual(call.query?.slug, ["a", "b"]);
    const tags = build({ resource: "tag", operation: "getAll", termFilters: { parent: "2" } });
    assert.equal(tags.call.query?.parent, undefined);
  });

  it("creates, updates, lists, and deletes comments", () => {
    const create = build({
      resource: "comment",
      operation: "create",
      commentFields: {
        post: "5",
        content: "Nice",
        authorName: "Ada",
        authorEmail: "a@b.c",
        status: "hold",
        karma: 0,
      },
    });
    assert.equal(create.call.path, "/comments");
    assert.deepEqual(create.call.body, {
      post: 5,
      content: "Nice",
      author_name: "Ada",
      author_email: "a@b.c",
      status: "hold",
      karma: 0,
    });
    const update = build({
      resource: "comment",
      operation: "update",
      id: "2",
      commentFields: { status: "spam" },
    });
    assert.equal(update.call.path, "/comments/2");
    const list = build({
      resource: "comment",
      operation: "getAll",
      commentFilters: { post: "5,6", status: "hold", orderby: "post", authorEmail: "a@b.c" },
    });
    assert.deepEqual(list.call.query?.post, ["5", "6"]);
    assert.equal(list.call.query?.status, "hold");
    assert.equal(list.call.query?.author_email, "a@b.c");
    assert.deepEqual(
      build({ resource: "comment", operation: "delete", id: "2", force: true }).call.query,
      { force: true, password: undefined },
    );
  });
});

describe("wordpress request: other resources", () => {
  it("gets, lists, updates, and deletes media", () => {
    assert.equal(build({ resource: "media", operation: "get", id: "11" }).call.path, "/media/11");
    const update = build({
      resource: "media",
      operation: "update",
      id: "11",
      mediaFields: { altText: "A cat", caption: "Cat", post: "5" },
    });
    assert.deepEqual(update.call.body, { alt_text: "A cat", caption: "Cat", post: 5 });
    const list = build({
      resource: "media",
      operation: "getAll",
      mediaFilters: { mediaType: "image", mimeType: "image/png", parent: "5" },
    });
    assert.equal(list.call.path, "/media");
    assert.equal(list.call.query?.media_type, "image");
    assert.equal(list.call.query?.mime_type, "image/png");
    assert.deepEqual(build({ resource: "media", operation: "delete", id: "11" }).call.query, {
      force: true,
    });
    assert.deepEqual(OPERATIONS_OF.media, ["create", "get", "getAll", "update", "delete"]);
  });

  it("handles reusable blocks", () => {
    const create = build({
      resource: "block",
      operation: "create",
      blockFields: { title: "CTA", content: "<!-- wp:paragraph -->", status: "publish" },
    });
    assert.equal(create.call.path, "/blocks");
    assert.deepEqual(create.call.body, {
      title: "CTA",
      content: "<!-- wp:paragraph -->",
      status: "publish",
    });
    assert.equal(build({ resource: "block", operation: "get", id: "2" }).call.path, "/blocks/2");
    assert.equal(
      build({ resource: "block", operation: "update", id: "2", blockFields: { title: "x" } }).call
        .path,
      "/blocks/2",
    );
    assert.equal(
      build({ resource: "block", operation: "getAll", blockFilters: { slug: "cta" } }).call.path,
      "/blocks",
    );
    assert.deepEqual(build({ resource: "block", operation: "delete", id: "2" }).call.query, {
      force: false,
    });
  });

  it("handles post revisions for each parent type", () => {
    const list = build({ resource: "postRevision", operation: "getAll", parentId: "5" });
    assert.equal(list.call.path, "/posts/5/revisions");
    const page = build({
      resource: "postRevision",
      operation: "get",
      revisionParentType: "page",
      parentId: "5",
      id: "9",
    });
    assert.equal(page.call.path, "/pages/5/revisions/9");
    const remove = build({
      resource: "postRevision",
      operation: "delete",
      revisionParentType: "block",
      parentId: "5",
      id: "9",
    });
    assert.deepEqual(remove.call, {
      method: "DELETE",
      path: "/blocks/5/revisions/9",
      query: { force: true },
    });
    assert.throws(() => build({ resource: "postRevision", operation: "getAll" }), /"parentId"/);
  });

  it("handles plugins", () => {
    assert.deepEqual(
      build({ resource: "plugin", operation: "create", pluginSlug: "akismet" }).call,
      { method: "POST", path: "/plugins", body: { slug: "akismet", status: "inactive" } },
    );
    assert.equal(
      build({ resource: "plugin", operation: "get", pluginId: "akismet/akismet" }).call.path,
      "/plugins/akismet/akismet",
    );
    assert.deepEqual(
      build({
        resource: "plugin",
        operation: "update",
        pluginId: "hello",
        pluginStatus: "inactive",
      }).call,
      { method: "POST", path: "/plugins/hello", body: { status: "inactive" } },
    );
    assert.equal(
      build({ resource: "plugin", operation: "delete", pluginId: "akismet/akismet" }).call.method,
      "DELETE",
    );
    const list = build({
      resource: "plugin",
      operation: "getAll",
      pluginFilters: { status: "active", search: "aki" },
    });
    assert.equal(list.unpaged, true);
    assert.deepEqual(list.call.query?.status, ["active"]);
    assert.throws(
      () => build({ resource: "plugin", operation: "get", pluginId: "../x/y.php" }),
      /not valid/,
    );
  });

  it("gets and updates the settings", () => {
    assert.deepEqual(build({ resource: "settings", operation: "get" }).call, {
      method: "GET",
      path: "/settings",
    });
    const { call } = build({
      resource: "settings",
      operation: "update",
      settingsFields: {
        title: "Site",
        dateFormat: "F j, Y",
        startOfWeek: 1,
        useSmilies: false,
        postsPerPage: 5,
        showOnFront: "page",
        pageOnFront: 2,
        defaultCommentStatus: "closed",
      },
    });
    assert.equal(call.path, "/settings");
    assert.deepEqual(call.body, {
      title: "Site",
      date_format: "F j, Y",
      start_of_week: 1,
      use_smilies: false,
      posts_per_page: 5,
      show_on_front: "page",
      page_on_front: 2,
      default_comment_status: "closed",
    });
    assert.throws(() => build({ resource: "settings", operation: "update" }), /at least one/);
  });

  it("searches", () => {
    const { call, list } = build({
      resource: "search",
      operation: "getAll",
      searchFilters: { search: "wp", type: "post", subtype: "post, page", exclude: "3" },
    });
    assert.equal(list, true);
    assert.equal(call.path, "/search");
    assert.equal(call.query?.search, "wp");
    assert.equal(call.query?.type, "post");
    assert.deepEqual(call.query?.subtype, ["post", "page"]);
    assert.deepEqual(call.query?.exclude, ["3"]);
  });

  it("uses a view or embed context for search, and no edit context", () => {
    assert.equal(
      build({ resource: "search", operation: "getAll", searchContext: "embed" }).call.query
        ?.context,
      "embed",
    );
    assert.equal(
      wordpressConfig.safeParse({ resource: "search", searchContext: "edit" }).success,
      false,
    );
  });

  it("sets the url, the logo, and the icon of the settings", () => {
    const { call } = build({
      resource: "settings",
      operation: "update",
      settingsFields: { url: " https://example.com ", siteLogo: 4, siteIcon: 0 },
    });
    assert.deepEqual(call.body, { url: "https://example.com", site_logo: 4, site_icon: 0 });
  });

  it("lists users with a list of post types", () => {
    const { call } = build({
      resource: "user",
      operation: "getAll",
      userFilters: { hasPublishedPosts: "post, page" },
    });
    assert.deepEqual(call.query?.has_published_posts, ["post", "page"]);
    assert.equal(
      build({ resource: "user", operation: "getAll", userFilters: { hasPublishedPosts: "false" } })
        .call.query?.has_published_posts,
      false,
    );
  });

  it("sends the password on a protected post and a comment delete", () => {
    assert.deepEqual(build({ operation: "get", id: "3", contentPassword: "pw" }).call.query, {
      context: undefined,
      password: "pw",
    });
    assert.deepEqual(
      build({ resource: "comment", operation: "delete", id: "3", contentPassword: "pw" }).call
        .query,
      { force: false, password: "pw" },
    );
  });

  it("sets the pattern sync status and the pattern categories of a block", () => {
    const unsynced = build({
      resource: "block",
      operation: "create",
      blockFields: { title: "B", patternSyncStatus: "unsynced", patternCategories: "4, 5" },
    });
    assert.deepEqual(unsynced.call.body, {
      title: "B",
      wp_pattern_category: [4, 5],
      meta: { wp_pattern_sync_status: "unsynced" },
    });
    const synced = build({
      resource: "block",
      operation: "update",
      id: "2",
      blockFields: { patternSyncStatus: "synced", meta: { a: 1 } },
    });
    assert.deepEqual(synced.call.body, { meta: { a: 1, wp_pattern_sync_status: "" } });
  });

  it("handles autosaves", () => {
    assert.equal(
      build({ resource: "autosave", operation: "getAll", parentId: "5" }).call.path,
      "/posts/5/autosaves",
    );
    assert.equal(
      build({
        resource: "autosave",
        operation: "get",
        revisionParentType: "page",
        parentId: "5",
        id: "8",
      }).call.path,
      "/pages/5/autosaves/8",
    );
    const create = build({
      resource: "autosave",
      operation: "create",
      parentId: "5",
      postFields: { title: "Draft", content: "x" },
    });
    assert.deepEqual(create.call, {
      method: "POST",
      path: "/posts/5/autosaves",
      body: { title: "Draft", content: "x" },
    });
    assert.throws(
      () => build({ resource: "autosave", operation: "create", parentId: "5" }),
      /at least one/,
    );
  });

  it("handles menus", () => {
    const create = build({
      resource: "menu",
      operation: "create",
      name: "Main",
      menuFields: { locations: "primary, footer", autoAdd: true, slug: "main" },
    });
    assert.deepEqual(create.call, {
      method: "POST",
      path: "/menus",
      body: { name: "Main", slug: "main", locations: ["primary", "footer"], auto_add: true },
    });
    assert.equal(build({ resource: "menu", operation: "get", id: "3" }).call.path, "/menus/3");
    assert.deepEqual(build({ resource: "menu", operation: "delete", id: "3" }).call, {
      method: "DELETE",
      path: "/menus/3",
      query: { force: true },
    });
    assert.equal(build({ resource: "menu", operation: "getAll" }).list, true);
    assert.throws(() => build({ resource: "menu", operation: "create" }), /"name"/);
  });

  it("handles menu items", () => {
    const create = build({
      resource: "menuItem",
      operation: "create",
      menuItemFields: {
        title: "Home",
        type: "custom",
        url: "https://example.com",
        menus: "3",
        parent: "0",
        menuOrder: 1,
        target: "_blank",
        classes: "a, b",
        xfn: "friend",
        status: "publish",
        object: "custom",
        objectId: "0",
      },
    });
    assert.equal(create.call.path, "/menu-items");
    assert.deepEqual(create.call.body, {
      title: "Home",
      type: "custom",
      status: "publish",
      parent: 0,
      classes: ["a", "b"],
      menu_order: 1,
      object: "custom",
      object_id: 0,
      target: "_blank",
      url: "https://example.com",
      xfn: ["friend"],
      menus: 3,
    });
    const same = build({
      resource: "menuItem",
      operation: "update",
      id: "9",
      menuItemFields: { target: "_self" },
    });
    assert.equal(same.call.path, "/menu-items/9");
    assert.deepEqual(same.call.body, { target: "" });
    const list = build({
      resource: "menuItem",
      operation: "getAll",
      menuItemFilters: { menus: "3", menusExclude: "4", menuOrder: 2, orderby: "menu_order" },
    });
    assert.deepEqual(list.call.query?.menus, ["3"]);
    assert.deepEqual(list.call.query?.menus_exclude, ["4"]);
    assert.equal(list.call.query?.menu_order, 2);
    assert.deepEqual(build({ resource: "menuItem", operation: "delete", id: "9" }).call.query, {
      force: true,
    });
  });

  it("gets menu locations", () => {
    assert.equal(
      build({ resource: "menuLocation", operation: "get", slugKey: "primary" }).call.path,
      "/menu-locations/primary",
    );
    const all = build({ resource: "menuLocation", operation: "getAll" });
    assert.equal(all.call.path, "/menu-locations");
    assert.equal(all.unpaged, true);
  });

  it("handles application passwords", () => {
    const UUID = "123e4567-e89b-12d3-a456-426614174000";
    assert.deepEqual(
      build({
        resource: "applicationPassword",
        operation: "create",
        userId: "me",
        applicationPasswordFields: { name: "zerodot", appId: UUID },
      }).call,
      {
        method: "POST",
        path: "/users/me/application-passwords",
        body: { name: "zerodot", app_id: UUID },
      },
    );
    assert.equal(
      build({ resource: "applicationPassword", operation: "getAll", userId: "4" }).call.path,
      "/users/4/application-passwords",
    );
    assert.equal(
      build({ resource: "applicationPassword", operation: "get", userId: "4", uuid: UUID }).call
        .path,
      `/users/4/application-passwords/${UUID}`,
    );
    assert.equal(
      build({
        resource: "applicationPassword",
        operation: "update",
        userId: "4",
        uuid: UUID,
        applicationPasswordFields: { name: "new" },
      }).call.body?.name,
      "new",
    );
    assert.equal(
      build({ resource: "applicationPassword", operation: "delete", userId: "4", uuid: UUID }).call
        .method,
      "DELETE",
    );
    assert.throws(
      () => build({ resource: "applicationPassword", operation: "get", userId: "4", uuid: "../x" }),
      /not a UUID/,
    );
    assert.throws(
      () => build({ resource: "applicationPassword", operation: "create", userId: "4" }),
      /"name"/,
    );
  });

  it("gets themes", () => {
    assert.equal(
      build({ resource: "theme", operation: "get", stylesheet: "twentytwentyfive" }).call.path,
      "/themes/twentytwentyfive",
    );
    const all = build({ resource: "theme", operation: "getAll", themeStatus: "active" });
    assert.equal(all.unpaged, true);
    assert.deepEqual(all.call.query?.status, ["active"]);
    assert.throws(
      () => build({ resource: "theme", operation: "get", stylesheet: "../x" }),
      /not valid/,
    );
  });

  it("builds an upload for a media item with the file name and the fields", () => {
    const { call, upload } = build({
      resource: "media",
      operation: "create",
      fileName: "cat.png",
      mediaFields: { title: "Cat", altText: "A cat", post: "5", status: "publish" },
    });
    assert.deepEqual(upload, { property: "data", fileName: "cat.png" });
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/media");
    assert.equal(call.query?.title, "Cat");
    assert.equal(call.query?.alt_text, "A cat");
    assert.equal(call.query?.post, 5);
    assert.equal(call.query?.status, "publish");
  });

  it("makes a safe content-disposition", () => {
    assert.equal(contentDisposition("cat.png"), 'attachment; filename="cat.png"');
    assert.equal(contentDisposition("../../etc/pass wd.png"), 'attachment; filename="pass wd.png"');
    assert.equal(
      contentDisposition('a"b;c.png'),
      `attachment; filename="a_b_c.png"; filename*=UTF-8''a%22b%3Bc.png`,
    );
    assert.equal(
      contentDisposition("café 1.png"),
      `attachment; filename="caf_ 1.png"; filename*=UTF-8''caf%C3%A9%201.png`,
    );
    assert.equal(contentDisposition(""), 'attachment; filename="upload"');
  });

  it("gets taxonomies, post types, and post statuses", () => {
    assert.equal(
      build({ resource: "taxonomy", operation: "get", slugKey: "category" }).call.path,
      "/taxonomies/category",
    );
    const taxonomies = build({
      resource: "taxonomy",
      operation: "getAll",
      taxonomyPostType: "post",
    });
    assert.equal(taxonomies.unpaged, true);
    assert.equal(taxonomies.call.query?.type, "post");
    assert.equal(
      build({ resource: "postType", operation: "get", slugKey: "page" }).call.path,
      "/types/page",
    );
    assert.equal(build({ resource: "postType", operation: "getAll" }).call.path, "/types");
    assert.equal(
      build({ resource: "postStatus", operation: "get", slugKey: "draft" }).call.path,
      "/statuses/draft",
    );
    assert.equal(build({ resource: "postStatus", operation: "getAll" }).call.path, "/statuses");
    assert.throws(
      () => build({ resource: "taxonomy", operation: "get", slugKey: "a/b" }),
      /not a name/,
    );
  });

  it("splits a comma list", () => {
    assert.deepEqual(csv(" a, b ,,c "), ["a", "b", "c"]);
    assert.deepEqual(csv(undefined), []);
  });
});

describe("wordpress api", () => {
  it("builds the address with commas for lists and drops empty values", () => {
    const url = urlOf(access, {
      method: "GET",
      path: "/posts",
      query: { include: ["1", "2"], search: "", exclude: [], per_page: 5, sticky: false },
    });
    assert.equal(url.toString(), `${BASE}/posts?include=1%2C2&per_page=5&sticky=false`);
  });

  it("checks the site address", () => {
    assert.equal(siteUrlOf("https://example.com/"), "https://example.com");
    assert.equal(siteUrlOf("http://example.com/blog//?a=1#x"), "http://example.com/blog");
    assert.throws(() => siteUrlOf("ftp://example.com"), /http/);
    assert.throws(() => siteUrlOf("file:///etc/passwd"), /http/);
    assert.throws(() => siteUrlOf("not a url"), /not a valid/);
    assert.throws(() => siteUrlOf("https://a:b@example.com"), /user name/);
  });

  it("sends a Basic login, a JSON body, and no redirects", async () => {
    const calls = mockFetch([{ body: { id: 1 } }]);
    await callWordPress(access, { method: "POST", path: "/posts", body: { title: "T" } }, options);
    assert.equal(calls[0]?.url, `${BASE}/posts`);
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    assert.equal(headers.authorization, `Basic ${Buffer.from("ada:pw pw").toString("base64")}`);
    assert.equal(headers["content-type"], "application/json");
    assert.equal(calls[0]?.init.redirect, "error");
    assert.equal(calls[0]?.init.body, JSON.stringify({ title: "T" }));
  });

  it("gives an error with the details, a hint, and no password", async () => {
    mockFetch([
      {
        status: 401,
        body: {
          code: "rest_cannot_create",
          message: "Sorry, you are not allowed to <b>create</b> posts.",
          data: { status: 401, params: { title: "Bad title" } },
        },
      },
    ]);
    const error = await callWordPress(
      access,
      { method: "POST", path: "/posts", body: {} },
      options,
    ).catch((caught: unknown) => caught);
    assert.ok(error instanceof WordPressError);
    assert.equal(error.status, 401);
    assert.equal(error.code, "rest_cannot_create");
    assert.match(error.message, /failed \(401\)/);
    assert.match(error.message, /not allowed to create posts/);
    assert.match(error.message, /title: Bad title/);
    assert.match(error.message, /application password/);
    assert.match(error.message, /rest_cannot_create/);
    assert.doesNotMatch(error.message, /pw pw/);
  });

  it("fails when the answer is not JSON", async () => {
    mock.method(
      globalThis,
      "fetch",
      async () => new Response("<html>Home</html>", { status: 200 }),
    );
    await assert.rejects(
      callWordPress(access, { method: "GET", path: "/posts" }, options),
      /did not answer with JSON.*site URL and the permalinks/,
    );
  });

  it("explains a redirect", async () => {
    mock.method(globalThis, "fetch", async () => {
      throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") });
    });
    await assert.rejects(
      callWordPress(access, { method: "GET", path: "/posts" }, options),
      /redirected.*final https URL/,
    );
    mock.restoreAll();
    mock.method(globalThis, "fetch", async () => {
      throw new TypeError("fetch failed", { cause: new Error("ECONNREFUSED") });
    });
    await assert.rejects(
      callWordPress(access, { method: "GET", path: "/posts" }, options),
      /fetch failed/,
    );
  });

  it("sends raw bytes and extra headers", async () => {
    const calls = mockFetch([{ body: { id: 1 } }]);
    await callWordPress(
      access,
      {
        method: "POST",
        path: "/media",
        query: { title: "Cat" },
        rawBody: new Uint8Array([1, 2, 3]),
        headers: {
          "content-type": "image/png",
          "content-disposition": 'attachment; filename="c.png"',
        },
      },
      options,
    );
    assert.equal(calls[0]?.url, `${BASE}/media?title=Cat`);
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    assert.equal(headers["content-type"], "image/png");
    assert.equal(headers["content-disposition"], 'attachment; filename="c.png"');
    assert.deepEqual([...((calls[0]?.init.body ?? new Uint8Array()) as Uint8Array)], [1, 2, 3]);
  });

  it("builds the upload call from binary data", () => {
    const call = uploadCall(
      { method: "POST", path: "/media" },
      { data: Buffer.from("abc").toString("base64"), mimeType: "image/png", fileName: "a.png" },
    );
    assert.deepEqual([...(call.rawBody ?? [])], [97, 98, 99]);
    assert.equal(call.headers?.["content-type"], "image/png");
    assert.equal(call.headers?.["content-disposition"], 'attachment; filename="a.png"');
    assert.throws(
      () => uploadCall({ method: "POST", path: "/media" }, { data: "", mimeType: "image/png" }),
      /empty/,
    );
  });

  it("reports a rate limit with the wait", async () => {
    mockFetch([{ status: 429, headers: { "retry-after": "12" } }]);
    const error = await callWordPress(access, { method: "GET", path: "/posts" }, options).catch(
      (caught: unknown) => caught,
    );
    assert.ok(error instanceof WordPressError);
    assert.equal(error.status, 429);
    assert.equal(error.retryAfter, 12);
    assert.match(error.message, /Try again in 12 seconds/);
  });

  it("follows the pages until the page count", async () => {
    const calls = mockFetch([
      { body: [{ id: 1 }, { id: 2 }], headers: { "x-wp-totalpages": "2" } },
      { body: [{ id: 3 }], headers: { "x-wp-totalpages": "2" } },
    ]);
    const items = await callWordPressList(
      access,
      { method: "GET", path: "/posts", query: { search: "a" } },
      null,
      options,
    );
    assert.deepEqual(items, [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.equal(calls.length, 2);
    assert.match(calls[0]?.url ?? "", /per_page=100/);
    assert.match(calls[0]?.url ?? "", /page=1/);
    assert.match(calls[1]?.url ?? "", /page=2/);
  });

  it("stops at the limit and asks for a small page", async () => {
    const calls = mockFetch([
      { body: [{ id: 1 }, { id: 2 }, { id: 3 }], headers: { "x-wp-totalpages": "9" } },
    ]);
    const items = await callWordPressList(access, { method: "GET", path: "/posts" }, 3, options);
    assert.equal(items.length, 3);
    assert.equal(calls.length, 1);
    assert.match(calls[0]?.url ?? "", /per_page=3/);
  });

  it("stops at a short page when there is no page count", async () => {
    const calls = mockFetch([{ body: [{ id: 1 }] }]);
    const items = await callWordPressList(access, { method: "GET", path: "/posts" }, null, options);
    assert.deepEqual(items, [{ id: 1 }]);
    assert.equal(calls.length, 1);
  });

  it("moves the offset and not the page when the call has an offset", async () => {
    const full = Array.from({ length: 100 }, (_, index) => ({ id: index }));
    const calls = mockFetch([
      { body: full, headers: { "x-wp-totalpages": "1" } },
      { body: [{ id: 9 }], headers: { "x-wp-totalpages": "1" } },
    ]);
    const items = await callWordPressList(
      access,
      { method: "GET", path: "/posts", query: { offset: 10 } },
      150,
      options,
    );
    assert.equal(items.length, 101);
    assert.match(calls[0]?.url ?? "", /offset=10&/);
    assert.match(calls[1]?.url ?? "", /offset=110/);
    assert.doesNotMatch(calls[0]?.url ?? "", /[?&]page=/);
  });

  it("makes one call for a list without paging, and gives the values of an object", async () => {
    const calls = mockFetch([{ body: { post: { slug: "post" }, page: { slug: "page" } } }]);
    const items = await callWordPressList(
      access,
      { method: "GET", path: "/types" },
      null,
      options,
      false,
    );
    assert.deepEqual(items, [{ slug: "post" }, { slug: "page" }]);
    assert.equal(calls.length, 1);
    assert.doesNotMatch(calls[0]?.url ?? "", /per_page/);
  });

  it("stops at an empty page", async () => {
    const calls = mockFetch([{ body: [] }]);
    assert.deepEqual(
      await callWordPressList(access, { method: "GET", path: "/posts" }, null, options),
      [],
    );
    assert.equal(calls.length, 1);
  });
});

describe("wordpress node", () => {
  it("creates a post and gives the object", async () => {
    const calls = mockFetch([{ body: { id: 5, link: "https://example.com/?p=5" } }]);
    const result = await run({ operation: "create", postFields: { title: "Hi" } });
    assert.deepEqual(result, { port: "out", data: { id: 5, link: "https://example.com/?p=5" } });
    assert.equal(calls[0]?.url, `${BASE}/posts`);
  });

  it("says success for an empty answer", async () => {
    assert.deepEqual(unwrap({}), { success: true });
    assert.deepEqual(unwrap({ deleted: true }), { deleted: true });
    mockFetch([{ status: 204 }]);
    assert.deepEqual(await run({ resource: "post", operation: "delete", id: "5" }), {
      port: "out",
      data: { success: true },
    });
  });

  it("uploads the binary data of the input to the media library", async () => {
    const calls = mockFetch([{ body: { id: 21 } }]);
    const definition = def("wordpress.api");
    const result = await definition.run({
      config: definition.config.parse({
        resource: "media",
        operation: "create",
        mediaFields: { altText: "Dog" },
      }),
      input: {
        binary: {
          data: {
            data: Buffer.from("png").toString("base64"),
            mimeType: "image/png",
            fileName: "dog.png",
          },
        },
      },
      credential,
      signal,
      scope: {},
      tables: null,
      sandbox: null,
    } as never);
    assert.deepEqual(result, { port: "out", data: { id: 21 } });
    assert.equal(calls[0]?.url, `${BASE}/media?alt_text=Dog`);
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    assert.equal(headers["content-type"], "image/png");
    assert.equal(headers["content-disposition"], 'attachment; filename="dog.png"');
    assert.deepEqual(
      [...((calls[0]?.init.body ?? new Uint8Array()) as Uint8Array)],
      [...Buffer.from("png")],
    );
  });

  it("lists with a limit", async () => {
    mockFetch([{ body: [{ id: 1 }, { id: 2 }, { id: 3 }] }]);
    const result = await run({ resource: "post", operation: "getAll", limit: 2 });
    assert.deepEqual(result, { port: "out", data: [{ id: 1 }, { id: 2 }] });
  });

  it("needs a WordPress credential", async () => {
    const definition = def("wordpress.api");
    await assert.rejects(
      Promise.resolve(
        definition.run({
          config: definition.config.parse({ operation: "get", id: "1" }),
          input: null,
          credential: { type: "other", data: {} },
          signal,
          scope: {},
          tables: null,
          sandbox: null,
        } as never),
      ),
      /needs a WordPress credential/,
    );
  });

  it("exports the node and the credential", () => {
    assert.deepEqual(
      nodes.map((node) => node.type),
      ["wordpress.api"],
    );
    assert.deepEqual(
      credentialTypes.map((type) => type.type),
      ["wordpress.applicationPassword"],
    );
  });
});

describe("wordpress credential", () => {
  const data = { siteUrl: "https://example.com", username: "ada", applicationPassword: "pw" };

  it("tests the login against the current user", async () => {
    const calls = mockFetch([{ body: { id: 1 } }]);
    await wordpressCredential.test?.({ type: "wordpress.applicationPassword", data } as never);
    assert.equal(calls[0]?.url, `${BASE}/users/me?context=edit`);
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    assert.equal(headers.authorization, `Basic ${Buffer.from("ada:pw").toString("base64")}`);
    assert.equal(calls[0]?.init.redirect, "error");
  });

  it("fails with a bad login", async () => {
    mockFetch([{ status: 401, body: { code: "incorrect_password", message: "Bad" } }]);
    await assert.rejects(
      wordpressCredential.test?.({
        type: "wordpress.applicationPassword",
        data,
      } as never) ?? Promise.resolve(),
      /failed \(401\)/,
    );
  });

  it("refuses a site address that is not http or https", async () => {
    await assert.rejects(
      wordpressCredential.test?.({
        type: "wordpress.applicationPassword",
        data: { ...data, siteUrl: "ftp://example.com" },
      } as never) ?? Promise.resolve(),
      /http/,
    );
  });

  it("marks the application password as secret", () => {
    assert.deepEqual(wordpressCredential.secretFields, ["applicationPassword"]);
  });
});
