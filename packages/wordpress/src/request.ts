// SPDX-License-Identifier: AGPL-3.0-only
import type { Call, Query } from "./api";
import type { WordPressConfig } from "./config";

export type WordPressRequest = {
  call: Call;
  /** A list: the node follows the pages. */
  list?: true;
  /** The list has no paging. The node makes one call. */
  unpaged?: true;
};

export const csv = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`WordPress ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be safe there: digits only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^[1-9][0-9]{0,18}$/.test(text)) {
    throw new Error(`WordPress ${operation}: "${name}" is not an ID`);
  }
  return text;
};

/** A name goes in a path: letters, digits, "_" and "-" only. */
const slug = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(text)) {
    throw new Error(`WordPress ${operation}: "${name}" is not a name`);
  }
  return text;
};

/** A plugin is `folder/file` or `file`, without ".php". */
const plugin = (value: string | undefined, operation: string): string => {
  const text = need(value, "pluginId", operation).trim();
  if (!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)?$/.test(text)) {
    throw new Error(`WordPress ${operation}: "pluginId" is not a plugin`);
  }
  return text;
};

/** One ID for a body. 0 is allowed, for example to clear a featured image. */
const intOf = (value: string | undefined, name: string, operation: string): number | undefined => {
  const text = value?.trim();
  if (!text) return undefined;
  if (!/^[0-9]{1,15}$/.test(text))
    throw new Error(`WordPress ${operation}: "${name}" is not an ID`);
  return Number(text);
};

/** A list of IDs from text with commas. */
const intsOf = (value: string | undefined, name: string, operation: string): number[] =>
  csv(value).map((item) => {
    if (!/^[0-9]{1,15}$/.test(item)) {
      throw new Error(`WordPress ${operation}: "${name}" has a value that is not an ID`);
    }
    return Number(item);
  });

/** A list of IDs for a query, as strings. */
const idsQuery = (value: string | undefined, name: string, operation: string): string[] =>
  intsOf(value, name, operation).map(String);

/** An object without the keys that have no value. */
const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(body).filter(([, value]) => {
      if (value === undefined || value === "") return false;
      if (Array.isArray(value)) return value.length > 0;
      if (value && typeof value === "object") return Object.keys(value).length > 0;
      return true;
    }),
  );

/** An update must change at least one field. */
const changes = (body: Record<string, unknown>, operation: string): Record<string, unknown> => {
  if (Object.keys(body).length === 0) {
    throw new Error(`WordPress ${operation} needs at least one field to change`);
  }
  return body;
};

const contextOf = (c: WordPressConfig): string | undefined =>
  c.context === "view" ? undefined : c.context;

const PATHS = {
  post: "/posts",
  page: "/pages",
  user: "/users",
  category: "/categories",
  tag: "/tags",
  comment: "/comments",
  media: "/media",
  block: "/blocks",
} as const;

type CollectionResource = keyof typeof PATHS;

const REVISION_PATHS = { post: "/posts", page: "/pages", block: "/blocks" } as const;

/** The ID of an item. A user can also be "me". */
const itemId = (c: WordPressConfig, op: string): string => {
  if (c.resource === "user" && c.id?.trim() === "me") return "me";
  return id(c.id, "id", op);
};

const itemPath = (c: WordPressConfig, op: string): string =>
  `${PATHS[c.resource as CollectionResource]}/${itemId(c, op)}`;

/** The fields of a post, a page, a block, or a media item as a body. */
const contentBody = (
  f: {
    title?: string;
    content?: string;
    excerpt?: string;
    slug?: string;
    status?: string;
    date?: string;
    dateGmt?: string;
    password?: string;
    author?: string;
    featuredMedia?: string;
    commentStatus?: string;
    pingStatus?: string;
    template?: string;
    meta?: Record<string, unknown>;
  },
  op: string,
): Record<string, unknown> => ({
  title: f.title,
  content: f.content,
  excerpt: f.excerpt,
  slug: f.slug?.trim(),
  status: f.status,
  date: f.date?.trim(),
  date_gmt: f.dateGmt?.trim(),
  password: f.password,
  author: intOf(f.author, "author", op),
  featured_media: intOf(f.featuredMedia, "featuredMedia", op),
  comment_status: f.commentStatus,
  ping_status: f.pingStatus,
  template: f.template,
  meta: f.meta,
});

type Dates = {
  search?: string;
  after?: string;
  before?: string;
  modifiedAfter?: string;
  modifiedBefore?: string;
};

const dateQuery = (f: Dates): Query => ({
  search: f.search?.trim(),
  after: f.after?.trim(),
  before: f.before?.trim(),
  modified_after: f.modifiedAfter?.trim(),
  modified_before: f.modifiedBefore?.trim(),
});

/** The WordPress call for one operation, without the network. */
export function buildRequest(c: WordPressConfig): WordPressRequest {
  const op = `${c.resource}.${c.operation}`;

  switch (op) {
    // post
    case "post.create": {
      const f = c.postFields;
      return {
        call: {
          method: "POST",
          path: PATHS.post,
          body: compact({
            ...contentBody(f, op),
            format: f.format,
            sticky: f.sticky,
            categories: intsOf(f.categories, "categories", op),
            tags: intsOf(f.tags, "tags", op),
          }),
        },
      };
    }
    case "post.update": {
      const f = c.postFields;
      return {
        call: {
          method: "POST",
          path: itemPath(c, op),
          body: changes(
            compact({
              ...contentBody(f, op),
              format: f.format,
              sticky: f.sticky,
              categories: intsOf(f.categories, "categories", op),
              tags: intsOf(f.tags, "tags", op),
            }),
            op,
          ),
        },
      };
    }
    case "post.getAll": {
      const f = c.postFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: PATHS.post,
          query: {
            context: contextOf(c),
            ...dateQuery(f),
            author: idsQuery(f.author, "author", op),
            author_exclude: idsQuery(f.authorExclude, "authorExclude", op),
            exclude: idsQuery(f.exclude, "exclude", op),
            include: idsQuery(f.include, "include", op),
            offset: f.offset,
            order: f.order,
            orderby: f.orderby,
            search_columns: csv(f.searchColumns),
            slug: csv(f.slug),
            status: csv(f.status),
            tax_relation: f.taxRelation,
            categories: idsQuery(f.categories, "categories", op),
            categories_exclude: idsQuery(f.categoriesExclude, "categoriesExclude", op),
            tags: idsQuery(f.tags, "tags", op),
            tags_exclude: idsQuery(f.tagsExclude, "tagsExclude", op),
            sticky: f.sticky,
          },
        },
      };
    }

    // page
    case "page.create":
    case "page.update": {
      const f = c.pageFields;
      const body = compact({
        ...contentBody(f, op),
        parent: intOf(f.parent, "parent", op),
        menu_order: f.menuOrder,
      });
      return {
        call:
          c.operation === "create"
            ? { method: "POST", path: PATHS.page, body }
            : { method: "POST", path: itemPath(c, op), body: changes(body, op) },
      };
    }
    case "page.getAll": {
      const f = c.pageFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: PATHS.page,
          query: {
            context: contextOf(c),
            ...dateQuery(f),
            author: idsQuery(f.author, "author", op),
            author_exclude: idsQuery(f.authorExclude, "authorExclude", op),
            exclude: idsQuery(f.exclude, "exclude", op),
            include: idsQuery(f.include, "include", op),
            menu_order: f.menuOrder,
            offset: f.offset,
            order: f.order,
            orderby: f.orderby,
            parent: idsQuery(f.parent, "parent", op),
            parent_exclude: idsQuery(f.parentExclude, "parentExclude", op),
            search_columns: csv(f.searchColumns),
            slug: csv(f.slug),
            status: csv(f.status),
          },
        },
      };
    }

    // user
    case "user.create": {
      const f = c.userFields;
      return {
        call: {
          method: "POST",
          path: PATHS.user,
          body: compact({
            username: need(c.username, "username", op).trim(),
            email: need(c.email, "email", op).trim(),
            password: need(c.password, "password", op),
            name: f.name,
            first_name: f.firstName,
            last_name: f.lastName,
            nickname: f.nickname,
            slug: f.slug?.trim(),
            url: f.url?.trim(),
            description: f.description,
            locale: f.locale?.trim(),
            roles: csv(f.roles),
            meta: f.meta,
          }),
        },
      };
    }
    case "user.update": {
      const f = c.userFields;
      return {
        call: {
          method: "POST",
          path: itemPath(c, op),
          body: changes(
            compact({
              email: c.email?.trim(),
              password: c.password,
              name: f.name,
              first_name: f.firstName,
              last_name: f.lastName,
              nickname: f.nickname,
              slug: f.slug?.trim(),
              url: f.url?.trim(),
              description: f.description,
              locale: f.locale?.trim(),
              roles: csv(f.roles),
              meta: f.meta,
            }),
            op,
          ),
        },
      };
    }
    case "user.delete":
      return {
        call: {
          method: "DELETE",
          path: itemPath(c, op),
          query: { force: true, reassign: id(c.reassign, "reassign", op) },
        },
      };
    case "user.getAll": {
      const f = c.userFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: PATHS.user,
          query: {
            context: contextOf(c),
            search: f.search?.trim(),
            exclude: idsQuery(f.exclude, "exclude", op),
            include: idsQuery(f.include, "include", op),
            offset: f.offset,
            order: f.order,
            orderby: f.orderby,
            slug: csv(f.slug),
            roles: csv(f.roles),
            capabilities: csv(f.capabilities),
            who: f.who,
            has_published_posts: f.hasPublishedPosts,
          },
        },
      };
    }

    // category and tag
    case "category.create":
    case "tag.create":
    case "category.update":
    case "tag.update": {
      const f = c.termFields;
      const body = compact({
        name: c.operation === "create" ? need(c.name, "name", op).trim() : c.name?.trim(),
        slug: f.slug?.trim(),
        description: f.description,
        parent: c.resource === "category" ? intOf(f.parent, "parent", op) : undefined,
        meta: f.meta,
      });
      return {
        call:
          c.operation === "create"
            ? { method: "POST", path: PATHS[c.resource as "category"], body }
            : {
                method: "POST",
                path: itemPath(c, op),
                body: changes(body, op),
              },
      };
    }
    case "category.getAll":
    case "tag.getAll": {
      const f = c.termFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: PATHS[c.resource as "category"],
          query: {
            context: contextOf(c),
            search: f.search?.trim(),
            exclude: idsQuery(f.exclude, "exclude", op),
            include: idsQuery(f.include, "include", op),
            offset: f.offset,
            order: f.order,
            orderby: f.orderby,
            hide_empty: f.hideEmpty,
            parent: c.resource === "category" ? f.parent?.trim() : undefined,
            post: f.post?.trim(),
            slug: csv(f.slug),
          },
        },
      };
    }
    case "category.delete":
    case "tag.delete":
    case "media.delete":
      return {
        call: { method: "DELETE", path: itemPath(c, op), query: { force: true } },
      };

    // comment
    case "comment.create":
    case "comment.update": {
      const f = c.commentFields;
      const body = compact({
        post: intOf(f.post, "post", op),
        parent: intOf(f.parent, "parent", op),
        content: f.content,
        author: intOf(f.author, "author", op),
        author_name: f.authorName,
        author_email: f.authorEmail,
        author_url: f.authorUrl,
        author_ip: f.authorIp,
        author_user_agent: f.authorUserAgent,
        date: f.date?.trim(),
        date_gmt: f.dateGmt?.trim(),
        status: f.status,
        karma: f.karma,
        meta: f.meta,
      });
      return {
        call:
          c.operation === "create"
            ? { method: "POST", path: PATHS.comment, body }
            : { method: "POST", path: itemPath(c, op), body: changes(body, op) },
      };
    }
    case "comment.getAll": {
      const f = c.commentFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: PATHS.comment,
          query: {
            context: contextOf(c),
            search: f.search?.trim(),
            after: f.after?.trim(),
            before: f.before?.trim(),
            author: idsQuery(f.author, "author", op),
            author_exclude: idsQuery(f.authorExclude, "authorExclude", op),
            author_email: f.authorEmail?.trim(),
            exclude: idsQuery(f.exclude, "exclude", op),
            include: idsQuery(f.include, "include", op),
            offset: f.offset,
            order: f.order,
            orderby: f.orderby,
            parent: idsQuery(f.parent, "parent", op),
            parent_exclude: idsQuery(f.parentExclude, "parentExclude", op),
            post: idsQuery(f.post, "post", op),
            status: f.status,
            type: f.type?.trim(),
            password: f.password,
          },
        },
      };
    }

    // media
    case "media.update": {
      const f = c.mediaFields;
      return {
        call: {
          method: "POST",
          path: itemPath(c, op),
          body: changes(
            compact({
              title: f.title,
              caption: f.caption,
              description: f.description,
              alt_text: f.altText,
              slug: f.slug?.trim(),
              status: f.status,
              date: f.date?.trim(),
              date_gmt: f.dateGmt?.trim(),
              author: intOf(f.author, "author", op),
              post: intOf(f.post, "post", op),
              comment_status: f.commentStatus,
              ping_status: f.pingStatus,
              template: f.template,
              meta: f.meta,
            }),
            op,
          ),
        },
      };
    }
    case "media.getAll": {
      const f = c.mediaFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: PATHS.media,
          query: {
            context: contextOf(c),
            ...dateQuery(f),
            author: idsQuery(f.author, "author", op),
            author_exclude: idsQuery(f.authorExclude, "authorExclude", op),
            exclude: idsQuery(f.exclude, "exclude", op),
            include: idsQuery(f.include, "include", op),
            offset: f.offset,
            order: f.order,
            orderby: f.orderby,
            parent: idsQuery(f.parent, "parent", op),
            parent_exclude: idsQuery(f.parentExclude, "parentExclude", op),
            search_columns: csv(f.searchColumns),
            slug: csv(f.slug),
            status: csv(f.status),
            media_type: f.mediaType,
            mime_type: f.mimeType?.trim(),
          },
        },
      };
    }

    // reusable block
    case "block.create":
    case "block.update": {
      const f = c.blockFields;
      const body = compact({
        title: f.title,
        content: f.content,
        slug: f.slug?.trim(),
        status: f.status,
        date: f.date?.trim(),
        date_gmt: f.dateGmt?.trim(),
        password: f.password,
        template: f.template,
        meta: f.meta,
      });
      return {
        call:
          c.operation === "create"
            ? { method: "POST", path: PATHS.block, body }
            : { method: "POST", path: itemPath(c, op), body: changes(body, op) },
      };
    }
    case "block.getAll": {
      const f = c.blockFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: PATHS.block,
          query: {
            context: contextOf(c),
            ...dateQuery(f),
            exclude: idsQuery(f.exclude, "exclude", op),
            include: idsQuery(f.include, "include", op),
            offset: f.offset,
            order: f.order,
            orderby: f.orderby,
            search_columns: csv(f.searchColumns),
            slug: csv(f.slug),
            status: csv(f.status),
          },
        },
      };
    }

    // post revision
    case "postRevision.get":
    case "postRevision.delete": {
      const path = `${REVISION_PATHS[c.revisionParentType]}/${id(c.parentId, "parentId", op)}/revisions/${id(c.id, "id", op)}`;
      return {
        call:
          c.operation === "get"
            ? { method: "GET", path, query: { context: contextOf(c) } }
            : { method: "DELETE", path, query: { force: true } },
      };
    }
    case "postRevision.getAll": {
      const f = c.revisionFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: `${REVISION_PATHS[c.revisionParentType]}/${id(c.parentId, "parentId", op)}/revisions`,
          query: {
            context: contextOf(c),
            search: f.search?.trim(),
            exclude: idsQuery(f.exclude, "exclude", op),
            include: idsQuery(f.include, "include", op),
            offset: f.offset,
            order: f.order,
            orderby: f.orderby,
          },
        },
      };
    }

    // plugin
    case "plugin.get":
      return {
        call: {
          method: "GET",
          path: `/plugins/${plugin(c.pluginId, op)}`,
          query: { context: contextOf(c) },
        },
      };
    case "plugin.getAll": {
      const f = c.pluginFilters;
      return {
        list: true,
        unpaged: true,
        call: {
          method: "GET",
          path: "/plugins",
          query: { context: contextOf(c), search: f.search?.trim(), status: csv(f.status) },
        },
      };
    }
    case "plugin.create":
      return {
        call: {
          method: "POST",
          path: "/plugins",
          body: { slug: slug(c.pluginSlug, "pluginSlug", op), status: c.pluginStatus },
        },
      };
    case "plugin.update":
      return {
        call: {
          method: "PUT",
          path: `/plugins/${plugin(c.pluginId, op)}`,
          body: { status: c.pluginStatus },
        },
      };
    case "plugin.delete":
      return { call: { method: "DELETE", path: `/plugins/${plugin(c.pluginId, op)}` } };

    // settings
    case "settings.get":
      return { call: { method: "GET", path: "/settings" } };
    case "settings.update": {
      const f = c.settingsFields;
      return {
        call: {
          method: "POST",
          path: "/settings",
          body: changes(
            compact({
              title: f.title,
              description: f.description,
              email: f.email?.trim(),
              timezone: f.timezone?.trim(),
              date_format: f.dateFormat,
              time_format: f.timeFormat,
              start_of_week: f.startOfWeek,
              language: f.language?.trim(),
              use_smilies: f.useSmilies,
              default_category: f.defaultCategory,
              default_post_format: f.defaultPostFormat,
              posts_per_page: f.postsPerPage,
              show_on_front: f.showOnFront,
              page_on_front: f.pageOnFront,
              page_for_posts: f.pageForPosts,
              default_ping_status: f.defaultPingStatus,
              default_comment_status: f.defaultCommentStatus,
            }),
            op,
          ),
        },
      };
    }

    // search
    case "search.getAll": {
      const f = c.searchFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: "/search",
          query: {
            context: contextOf(c),
            search: f.search?.trim(),
            type: f.type,
            subtype: csv(f.subtype),
            exclude: idsQuery(f.exclude, "exclude", op),
            include: idsQuery(f.include, "include", op),
          },
        },
      };
    }

    // taxonomy, post type, post status
    case "taxonomy.get":
      return {
        call: {
          method: "GET",
          path: `/taxonomies/${slug(c.slugKey, "slugKey", op)}`,
          query: { context: contextOf(c) },
        },
      };
    case "taxonomy.getAll":
      return {
        list: true,
        unpaged: true,
        call: {
          method: "GET",
          path: "/taxonomies",
          query: { context: contextOf(c), type: c.taxonomyPostType?.trim() },
        },
      };
    case "postType.get":
      return {
        call: {
          method: "GET",
          path: `/types/${slug(c.slugKey, "slugKey", op)}`,
          query: { context: contextOf(c) },
        },
      };
    case "postType.getAll":
      return {
        list: true,
        unpaged: true,
        call: { method: "GET", path: "/types", query: { context: contextOf(c) } },
      };
    case "postStatus.get":
      return {
        call: {
          method: "GET",
          path: `/statuses/${slug(c.slugKey, "slugKey", op)}`,
          query: { context: contextOf(c) },
        },
      };
    case "postStatus.getAll":
      return {
        list: true,
        unpaged: true,
        call: { method: "GET", path: "/statuses", query: { context: contextOf(c) } },
      };

    // get and delete of items with an ID
    case "post.get":
    case "page.get":
    case "user.get":
    case "category.get":
    case "tag.get":
    case "comment.get":
    case "media.get":
    case "block.get":
      return {
        call: { method: "GET", path: itemPath(c, op), query: { context: contextOf(c) } },
      };
    case "post.delete":
    case "page.delete":
    case "comment.delete":
    case "block.delete":
      return {
        call: { method: "DELETE", path: itemPath(c, op), query: { force: c.force } },
      };
  }
  throw new Error(`Unknown WordPress operation "${op}"`);
}
