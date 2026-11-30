// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

// Resource and operation names follow the WordPress REST API (wp/v2).

export const RESOURCES = [
  "post",
  "page",
  "user",
  "category",
  "tag",
  "comment",
  "media",
  "block",
  "postRevision",
  "autosave",
  "menu",
  "menuItem",
  "menuLocation",
  "applicationPassword",
  "theme",
  "plugin",
  "settings",
  "search",
  "taxonomy",
  "postType",
  "postStatus",
] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  post: ["create", "get", "getAll", "update", "delete"],
  page: ["create", "get", "getAll", "update", "delete"],
  user: ["create", "get", "getAll", "update", "delete"],
  category: ["create", "get", "getAll", "update", "delete"],
  tag: ["create", "get", "getAll", "update", "delete"],
  comment: ["create", "get", "getAll", "update", "delete"],
  media: ["create", "get", "getAll", "update", "delete"],
  block: ["create", "get", "getAll", "update", "delete"],
  postRevision: ["get", "getAll", "delete"],
  autosave: ["create", "get", "getAll"],
  menu: ["create", "get", "getAll", "update", "delete"],
  menuItem: ["create", "get", "getAll", "update", "delete"],
  menuLocation: ["get", "getAll"],
  applicationPassword: ["create", "get", "getAll", "update", "delete"],
  theme: ["get", "getAll"],
  plugin: ["create", "get", "getAll", "update", "delete"],
  settings: ["get", "update"],
  search: ["getAll"],
  taxonomy: ["get", "getAll"],
  postType: ["get", "getAll"],
  postStatus: ["get", "getAll"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

/** Labels and hints for the options of a select. Each option has a label and a hint. */
const opts = <K extends string>(map: Record<K, readonly [label: string, hint: string]>) => {
  const entries = Object.entries<readonly [string, string]>(map);
  return {
    labels: Object.fromEntries(entries.map(([key, [label]]) => [key, label])),
    hints: Object.fromEntries(entries.map(([key, [, hint]]) => [key, hint])),
  };
};

export const CONTEXTS = ["view", "embed", "edit"] as const;
export const ORDERS = ["asc", "desc"] as const;
export const CONTENT_STATUSES = ["publish", "future", "draft", "pending", "private"] as const;
export const OPEN_CLOSED = ["open", "closed"] as const;
export const POST_FORMATS = [
  "standard",
  "aside",
  "chat",
  "gallery",
  "link",
  "image",
  "quote",
  "status",
  "video",
  "audio",
] as const;
export const POST_ORDERBY = [
  "author",
  "date",
  "id",
  "include",
  "modified",
  "parent",
  "relevance",
  "slug",
  "include_slugs",
  "title",
] as const;
export const PAGE_ORDERBY = [...POST_ORDERBY, "menu_order"] as const;
export const USER_ORDERBY = [
  "id",
  "include",
  "name",
  "registered_date",
  "slug",
  "include_slugs",
  "email",
  "url",
] as const;
export const TERM_ORDERBY = [
  "id",
  "include",
  "name",
  "slug",
  "include_slugs",
  "term_group",
  "description",
  "count",
] as const;
export const COMMENT_ORDERBY = [
  "date",
  "date_gmt",
  "id",
  "include",
  "post",
  "parent",
  "type",
] as const;
export const REVISION_ORDERBY = [
  "date",
  "id",
  "include",
  "relevance",
  "slug",
  "include_slugs",
  "title",
] as const;
export const COMMENT_STATUSES = ["approved", "hold", "spam", "trash"] as const;
export const COMMENT_FILTER_STATUSES = ["approve", "hold", "spam", "trash", "all"] as const;
export const MEDIA_TYPES = ["image", "video", "text", "application", "audio"] as const;
export const SEARCH_TYPES = ["post", "term", "post-format"] as const;
export const REVISION_PARENTS = ["post", "page", "block"] as const;
export const SEARCH_CONTEXTS = ["view", "embed"] as const;
export const PLUGIN_STATUSES = ["active", "inactive"] as const;
export const SHOW_ON_FRONT = ["posts", "page"] as const;

const contextMeta = opts({
  view: ["View", "The normal fields for a reader"],
  embed: ["Embed", "A short set of fields, as in an embed"],
  edit: ["Edit", "All fields, with the raw content. The user needs the edit right"],
});
const orderMeta = opts({
  asc: ["Ascending", "From the smallest to the largest value"],
  desc: ["Descending", "From the largest to the smallest value"],
});
const statusMeta = opts({
  publish: ["Published", "Visible to all readers"],
  future: ["Scheduled", "Publish at the date that is set"],
  draft: ["Draft", "Not published"],
  pending: ["Pending Review", "Waits for an editor to review"],
  private: ["Private", "Visible only to users with the right"],
});
const openClosedMeta = opts({
  open: ["Open", "Allowed"],
  closed: ["Closed", "Not allowed"],
});
const formatMeta = opts({
  standard: ["Standard", "A normal post"],
  aside: ["Aside", "A short note without a title"],
  chat: ["Chat", "A chat transcript"],
  gallery: ["Gallery", "A gallery of images"],
  link: ["Link", "A link to another site"],
  image: ["Image", "A single image"],
  quote: ["Quote", "A quotation"],
  status: ["Status", "A short status update"],
  video: ["Video", "A single video"],
  audio: ["Audio", "An audio file"],
});
const postOrderbyMeta = opts({
  author: ["Author", "Sort by the author"],
  date: ["Date", "Sort by the publish date"],
  id: ["ID", "Sort by the ID"],
  include: ["Include", "Keep the order of the Include list"],
  modified: ["Modified", "Sort by the last change"],
  parent: ["Parent", "Sort by the parent ID"],
  relevance: ["Relevance", "Sort by the match with the search text"],
  slug: ["Slug", "Sort by the slug"],
  include_slugs: ["Include Slugs", "Keep the order of the Slug list"],
  title: ["Title", "Sort by the title"],
});
const pageOrderbyMeta = {
  labels: { ...postOrderbyMeta.labels, menu_order: "Menu Order" },
  hints: { ...postOrderbyMeta.hints, menu_order: "Sort by the menu order of the page" },
};
const userOrderbyMeta = opts({
  id: ["ID", "Sort by the ID"],
  include: ["Include", "Keep the order of the Include list"],
  name: ["Name", "Sort by the display name"],
  registered_date: ["Registered Date", "Sort by the date of registration"],
  slug: ["Slug", "Sort by the slug"],
  include_slugs: ["Include Slugs", "Keep the order of the Slug list"],
  email: ["Email", "Sort by the email address"],
  url: ["URL", "Sort by the web address"],
});
const termOrderbyMeta = opts({
  id: ["ID", "Sort by the ID"],
  include: ["Include", "Keep the order of the Include list"],
  name: ["Name", "Sort by the name"],
  slug: ["Slug", "Sort by the slug"],
  include_slugs: ["Include Slugs", "Keep the order of the Slug list"],
  term_group: ["Term Group", "Sort by the term group"],
  description: ["Description", "Sort by the description"],
  count: ["Count", "Sort by the number of posts"],
});
const commentOrderbyMeta = opts({
  date: ["Date", "Sort by the date"],
  date_gmt: ["Date GMT", "Sort by the date in GMT"],
  id: ["ID", "Sort by the ID"],
  include: ["Include", "Keep the order of the Include list"],
  post: ["Post", "Sort by the ID of the post"],
  parent: ["Parent", "Sort by the ID of the parent comment"],
  type: ["Type", "Sort by the comment type"],
});
const revisionOrderbyMeta = opts({
  date: ["Date", "Sort by the date"],
  id: ["ID", "Sort by the ID"],
  include: ["Include", "Keep the order of the Include list"],
  relevance: ["Relevance", "Sort by the match with the search text"],
  slug: ["Slug", "Sort by the slug"],
  include_slugs: ["Include Slugs", "Keep the order of the Slug list"],
  title: ["Title", "Sort by the title"],
});

const isList = on({
  post: ["getAll"],
  page: ["getAll"],
  user: ["getAll"],
  category: ["getAll"],
  tag: ["getAll"],
  comment: ["getAll"],
  media: ["getAll"],
  block: ["getAll"],
  postRevision: ["getAll"],
  autosave: ["getAll"],
  menu: ["getAll"],
  menuItem: ["getAll"],
  menuLocation: ["getAll"],
  applicationPassword: ["getAll"],
  theme: ["getAll"],
  plugin: ["getAll"],
  search: ["getAll"],
  taxonomy: ["getAll"],
  postType: ["getAll"],
  postStatus: ["getAll"],
});

const hasId = on({
  post: ["get", "update", "delete"],
  page: ["get", "update", "delete"],
  user: ["get", "update", "delete"],
  category: ["get", "update", "delete"],
  tag: ["get", "update", "delete"],
  comment: ["get", "update", "delete"],
  media: ["get", "update", "delete"],
  block: ["get", "update", "delete"],
  menu: ["get", "update", "delete"],
  menuItem: ["get", "update", "delete"],
  postRevision: ["get", "delete"],
  autosave: ["get"],
});

const hasContext = on({
  post: ["get", "getAll"],
  page: ["get", "getAll"],
  user: ["get", "getAll"],
  category: ["get", "getAll"],
  tag: ["get", "getAll"],
  comment: ["get", "getAll"],
  media: ["get", "getAll"],
  block: ["get", "getAll"],
  postRevision: ["get", "getAll"],
  autosave: ["get", "getAll"],
  menu: ["get", "getAll"],
  menuItem: ["get", "getAll"],
  menuLocation: ["get", "getAll"],
  applicationPassword: ["get", "getAll"],
  theme: ["get", "getAll"],
  plugin: ["get", "getAll"],
  taxonomy: ["get", "getAll"],
  postType: ["get", "getAll"],
  postStatus: ["get", "getAll"],
});

const idList = (description: string) =>
  z.string().meta({ description: `${description}. IDs with commas between` });
const metaField = z.record(z.string(), z.unknown()).meta({
  ui: "fields",
  title: "Meta",
  description: "Values of registered meta fields. The key is the name of the meta field",
});
const dateText = (description: string) => z.string().meta({ description });

export const wordpressConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("post")
      .meta({
        ...opts({
          post: ["Post", "Create, get, list, change, or delete a post"],
          page: ["Page", "Create, get, list, change, or delete a page"],
          user: ["User", "Create, get, list, change, or delete a user"],
          category: ["Category", "Manage the categories of posts"],
          tag: ["Tag", "Manage the tags of posts"],
          comment: ["Comment", "Manage the comments on posts"],
          media: ["Media", "Get, list, change, or delete an item of the media library"],
          block: ["Reusable Block", "Manage reusable blocks (wp_block)"],
          postRevision: ["Post Revision", "Get, list, or delete the revisions of a post or page"],
          autosave: ["Autosave", "Get, list, or create the autosaves of a post, page, or block"],
          menu: ["Menu", "Manage the navigation menus"],
          menuItem: ["Menu Item", "Manage the items of the navigation menus"],
          menuLocation: ["Menu Location", "Get the menu locations of the theme"],
          applicationPassword: [
            "Application Password",
            "Manage the application passwords of a user",
          ],
          theme: ["Theme", "Get the installed themes"],
          plugin: ["Plugin", "List, install, activate, deactivate, or delete a plugin"],
          settings: ["Settings", "Get or change the settings of the site"],
          search: ["Search", "Search the posts, terms, and post formats of the site"],
          taxonomy: ["Taxonomy", "Get the taxonomies of the site"],
          postType: ["Post Type", "Get the post types of the site"],
          postStatus: ["Post Status", "Get the post statuses of the site"],
        }),
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("create")
      .meta({
        ...opts({
          create: ["Create", "Create a new item"],
          get: ["Get", "Get one item"],
          getAll: ["Get Many", "Get many items"],
          update: ["Update", "Change an item"],
          delete: ["Delete", "Delete an item"],
        }),
      }),
    context: z
      .enum(CONTEXTS)
      .default("view")
      .meta({
        ...hasContext,
        ...contextMeta,
        description: "The scope of the fields in the answer",
      }),

    searchContext: z
      .enum(SEARCH_CONTEXTS)
      .default("view")
      .meta({
        ...on({ search: ["getAll"] }),
        title: "Context",
        ...opts({
          view: ["View", "The normal fields for a reader"],
          embed: ["Embed", "A short set of fields, as in an embed"],
        }),
        description: "The scope of the fields in the answer. Search has no edit context",
      }),
    contentPassword: z
      .string()
      .optional()
      .meta({
        ...on({
          post: ["get"],
          page: ["get"],
          block: ["get"],
          comment: ["get", "delete"],
        }),
        title: "Password",
        description: "The password of a protected post. Leave empty for an open item",
      }),

    // ID of one item
    id: z
      .string()
      .optional()
      .meta({
        ...hasId,
        title: "ID",
        placeholder: "123",
        description: "The ID of the item. For a user, use me for the user of the credential",
        requiredWhenShown: true,
      }),
    slugKey: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["taxonomy", "postType", "postStatus", "menuLocation"], operation: ["get"] },
        ],
        title: "Name",
        placeholder: "category",
        description:
          "The name of the taxonomy, post type, post status, or menu location, such as category",
        requiredWhenShown: true,
      }),
    pluginId: z
      .string()
      .optional()
      .meta({
        ...on({ plugin: ["get", "update", "delete"] }),
        title: "Plugin",
        placeholder: "akismet/akismet",
        description:
          "The plugin file without .php. For a plugin in a folder: folder/file, such as akismet/akismet",
        requiredWhenShown: true,
      }),
    pluginSlug: z
      .string()
      .optional()
      .meta({
        ...on({ plugin: ["create"] }),
        title: "Plugin Slug",
        placeholder: "akismet",
        description: "The slug of the plugin in the WordPress.org directory",
        requiredWhenShown: true,
      }),
    pluginStatus: z
      .enum(PLUGIN_STATUSES)
      .default("active")
      .meta({
        ...on({ plugin: ["update"] }),
        title: "Status",
        ...opts({
          active: [
            "Active",
            "Turn the plugin on. On a multisite network the answer can say network-active",
          ],
          inactive: ["Inactive", "Turn the plugin off"],
        }),
      }),
    pluginCreateStatus: z
      .enum(PLUGIN_STATUSES)
      .default("inactive")
      .meta({
        ...on({ plugin: ["create"] }),
        title: "Status",
        ...opts({
          active: [
            "Active",
            "Install the plugin and turn it on. On a multisite network the answer can say network-active",
          ],
          inactive: ["Inactive", "Install the plugin and keep it off"],
        }),
      }),
    revisionParentType: z
      .enum(REVISION_PARENTS)
      .default("post")
      .meta({
        ...on({ postRevision: ["get", "getAll", "delete"], autosave: ["create", "get", "getAll"] }),
        title: "Parent Type",
        ...opts({
          post: ["Post", "The revisions of a post"],
          page: ["Page", "The revisions of a page"],
          block: ["Reusable Block", "The revisions of a reusable block"],
        }),
      }),
    parentId: z
      .string()
      .optional()
      .meta({
        ...on({ postRevision: ["get", "getAll", "delete"], autosave: ["create", "get", "getAll"] }),
        title: "Parent ID",
        placeholder: "123",
        description: "The ID of the post, page, or block that has the revisions or autosaves",
        requiredWhenShown: true,
      }),

    // user
    username: z
      .string()
      .optional()
      .meta({
        ...on({ user: ["create"] }),
        description: "The login name of the new user",
        requiredWhenShown: true,
      }),
    email: z
      .string()
      .optional()
      .meta({
        ...on({ user: ["create", "update"] }),
        description: "The email address of the user. Create needs it",
        requiredWhen: { operation: ["create"] },
      }),
    password: z
      .string()
      .optional()
      .meta({
        ...on({ user: ["create", "update"] }),
        description: "The password of the user. Create needs it",
        requiredWhen: { operation: ["create"] },
      }),
    userFields: z
      .object({
        name: z.string().meta({ description: "The display name" }),
        firstName: z.string(),
        lastName: z.string(),
        nickname: z.string(),
        slug: z.string(),
        url: z.string().meta({ title: "URL", description: "The web address of the user" }),
        description: z.string().meta({ description: "The biography of the user" }),
        locale: z.string().meta({ description: "The locale, such as en_US. Empty is the site" }),
        roles: z.string().meta({ description: "Role names with commas between, such as editor" }),
        meta: metaField,
      })
      .partial()
      .default({})
      .meta({ ...on({ user: ["create", "update"] }), title: "Additional Fields" }),
    reassign: z
      .string()
      .optional()
      .meta({
        ...on({ user: ["delete"] }),
        title: "Reassign To",
        placeholder: "1",
        description:
          "The ID of the user that gets the posts and links of the deleted user. Empty: WordPress deletes them",
      }),

    // category and tag
    name: z
      .string()
      .optional()
      .meta({
        ...on({
          category: ["create", "update"],
          tag: ["create", "update"],
          menu: ["create", "update"],
        }),
        description: "The name of the term or menu. Create needs it",
        requiredWhen: { operation: ["create"] },
      }),
    termFields: z
      .object({
        slug: z.string(),
        description: z.string(),
        parent: z.string().meta({
          title: "Parent ID",
          description: "The ID of the parent category. Tags do not have a parent",
        }),
        meta: metaField,
      })
      .partial()
      .default({})
      .meta({
        ...on({ category: ["create", "update"], tag: ["create", "update"] }),
        title: "Additional Fields",
      }),

    // post
    postFields: z
      .object({
        title: z.string(),
        content: z.string().meta({ ui: "code", description: "The content as HTML or blocks" }),
        excerpt: z.string(),
        slug: z.string(),
        status: z.enum(CONTENT_STATUSES).meta(statusMeta),
        date: dateText("The date in the site time zone, as ISO 8601"),
        dateGmt: z
          .string()
          .meta({ title: "Date GMT", description: "The date in GMT, as ISO 8601" }),
        password: z.string().meta({ description: "A password that protects the post" }),
        author: z.string().meta({ description: "The ID of the author" }),
        featuredMedia: z.string().meta({ description: "The ID of the featured image" }),
        commentStatus: z.enum(OPEN_CLOSED).meta(openClosedMeta),
        pingStatus: z.enum(OPEN_CLOSED).meta(openClosedMeta),
        format: z.enum(POST_FORMATS).meta(formatMeta),
        sticky: z.boolean().meta({ description: "Put the post at the top of the blog" }),
        template: z.string().meta({ description: "The theme file for the post" }),
        categories: idList("The IDs of the categories"),
        tags: idList("The IDs of the tags"),
        meta: metaField,
      })
      .partial()
      .default({})
      .meta({ ...on({ post: ["create", "update"] }), title: "Additional Fields" }),
    postFilters: z
      .object({
        search: z.string().meta({ description: "Only items that match this text" }),
        after: dateText("Only items after this date, as ISO 8601"),
        before: dateText("Only items before this date, as ISO 8601"),
        modifiedAfter: dateText("Only items changed after this date, as ISO 8601"),
        modifiedBefore: dateText("Only items changed before this date, as ISO 8601"),
        author: idList("Only items of these author IDs"),
        authorExclude: idList("No items of these author IDs"),
        exclude: idList("No items with these IDs"),
        include: idList("Only items with these IDs"),
        offset: z.number().int().min(0).meta({ description: "Skip this number of items" }),
        order: z.enum(ORDERS).meta(orderMeta),
        orderby: z.enum(POST_ORDERBY).meta({ title: "Order By", ...postOrderbyMeta }),
        searchColumns: z.string().meta({
          description:
            "Columns for the search, with commas: post_title, post_content, post_excerpt",
        }),
        slug: z.string().meta({ description: "Only items with these slugs, with commas between" }),
        status: z.string().meta({
          description:
            "Statuses with commas between: publish, future, draft, pending, private, trash, any. The default is publish",
        }),
        taxRelation: z.enum(["AND", "OR"]).meta({
          title: "Taxonomy Relation",
          ...opts({
            AND: ["And", "An item must match all taxonomy filters"],
            OR: ["Or", "An item must match one taxonomy filter"],
          }),
        }),
        categories: idList("Only items in these category IDs"),
        categoriesExclude: idList("No items in these category IDs"),
        tags: idList("Only items with these tag IDs"),
        tagsExclude: idList("No items with these tag IDs"),
        sticky: z.boolean().meta({ description: "Only sticky posts" }),
      })
      .partial()
      .default({})
      .meta({ ...on({ post: ["getAll"] }), title: "Filters" }),

    // page
    pageFields: z
      .object({
        title: z.string(),
        content: z.string().meta({ ui: "code", description: "The content as HTML or blocks" }),
        excerpt: z.string(),
        slug: z.string(),
        status: z.enum(CONTENT_STATUSES).meta(statusMeta),
        date: dateText("The date in the site time zone, as ISO 8601"),
        dateGmt: z
          .string()
          .meta({ title: "Date GMT", description: "The date in GMT, as ISO 8601" }),
        password: z.string().meta({ description: "A password that protects the page" }),
        author: z.string().meta({ description: "The ID of the author" }),
        featuredMedia: z.string().meta({ description: "The ID of the featured image" }),
        parent: z.string().meta({ title: "Parent ID", description: "The ID of the parent page" }),
        menuOrder: z.number().int().meta({ description: "The order of the page in a menu" }),
        commentStatus: z.enum(OPEN_CLOSED).meta(openClosedMeta),
        pingStatus: z.enum(OPEN_CLOSED).meta(openClosedMeta),
        template: z.string().meta({ description: "The theme file for the page" }),
        meta: metaField,
      })
      .partial()
      .default({})
      .meta({ ...on({ page: ["create", "update"] }), title: "Additional Fields" }),
    pageFilters: z
      .object({
        search: z.string().meta({ description: "Only items that match this text" }),
        after: dateText("Only items after this date, as ISO 8601"),
        before: dateText("Only items before this date, as ISO 8601"),
        modifiedAfter: dateText("Only items changed after this date, as ISO 8601"),
        modifiedBefore: dateText("Only items changed before this date, as ISO 8601"),
        author: idList("Only items of these author IDs"),
        authorExclude: idList("No items of these author IDs"),
        exclude: idList("No items with these IDs"),
        include: idList("Only items with these IDs"),
        menuOrder: z.number().int().meta({ description: "Only pages with this menu order" }),
        offset: z.number().int().min(0).meta({ description: "Skip this number of items" }),
        order: z.enum(ORDERS).meta(orderMeta),
        orderby: z.enum(PAGE_ORDERBY).meta({ title: "Order By", ...pageOrderbyMeta }),
        parent: idList("Only pages with these parent page IDs"),
        parentExclude: idList("No pages with these parent page IDs"),
        searchColumns: z.string().meta({
          description:
            "Columns for the search, with commas: post_title, post_content, post_excerpt",
        }),
        slug: z.string().meta({ description: "Only items with these slugs, with commas between" }),
        status: z.string().meta({
          description:
            "Statuses with commas between: publish, future, draft, pending, private, trash, any. The default is publish",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ page: ["getAll"] }), title: "Filters" }),

    // user filters
    userFilters: z
      .object({
        search: z.string().meta({ description: "Only users that match this text" }),
        exclude: idList("No users with these IDs"),
        include: idList("Only users with these IDs"),
        offset: z.number().int().min(0).meta({ description: "Skip this number of users" }),
        order: z.enum(ORDERS).meta(orderMeta),
        orderby: z.enum(USER_ORDERBY).meta({ title: "Order By", ...userOrderbyMeta }),
        slug: z.string().meta({ description: "Only users with these slugs, with commas between" }),
        roles: z.string().meta({ description: "Only users with these roles, with commas between" }),
        capabilities: z.string().meta({
          description: "Only users with these capabilities, with commas between",
        }),
        who: z.enum(["authors"]).meta({
          ...opts({ authors: ["Authors", "Only users that have published posts"] }),
        }),
        hasPublishedPosts: z.string().meta({
          description:
            "true, false, or post types with commas between, such as post,page. Only users with published items",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ user: ["getAll"] }), title: "Filters" }),

    // term filters
    termFilters: z
      .object({
        search: z.string().meta({ description: "Only terms that match this text" }),
        exclude: idList("No terms with these IDs"),
        include: idList("Only terms with these IDs"),
        offset: z.number().int().min(0).meta({ description: "Skip this number of terms" }),
        order: z.enum(ORDERS).meta(orderMeta),
        orderby: z.enum(TERM_ORDERBY).meta({ title: "Order By", ...termOrderbyMeta }),
        hideEmpty: z.boolean().meta({ description: "Only terms that have posts" }),
        parent: z.string().meta({
          title: "Parent ID",
          description: "Only categories with this parent ID. Tags do not have a parent",
        }),
        post: z.string().meta({ title: "Post ID", description: "Only terms of this post ID" }),
        slug: z.string().meta({ description: "Only terms with these slugs, with commas between" }),
      })
      .partial()
      .default({})
      .meta({
        ...on({ category: ["getAll"], tag: ["getAll"], menu: ["getAll"] }),
        title: "Filters",
      }),

    // comment
    commentFields: z
      .object({
        post: z.string().meta({ title: "Post ID", description: "The ID of the post" }),
        parent: z.string().meta({
          title: "Parent ID",
          description: "The ID of the parent comment, for a reply",
        }),
        content: z.string().meta({ description: "The text of the comment" }),
        author: z.string().meta({ description: "The ID of the user that wrote the comment" }),
        authorName: z.string(),
        authorEmail: z.string(),
        authorUrl: z.string().meta({ title: "Author URL" }),
        authorIp: z.string().meta({ title: "Author IP" }),
        authorUserAgent: z.string(),
        date: dateText("The date in the site time zone, as ISO 8601"),
        dateGmt: z
          .string()
          .meta({ title: "Date GMT", description: "The date in GMT, as ISO 8601" }),
        status: z.enum(COMMENT_STATUSES).meta(
          opts({
            approved: ["Approved", "Visible to readers"],
            hold: ["Hold", "Waits for a moderator"],
            spam: ["Spam", "Marked as spam"],
            trash: ["Trash", "In the trash"],
          }),
        ),
        karma: z.number().int().meta({ description: "The karma of the comment" }),
        meta: metaField,
      })
      .partial()
      .default({})
      .meta({ ...on({ comment: ["create", "update"] }), title: "Additional Fields" }),
    commentFilters: z
      .object({
        search: z.string().meta({ description: "Only comments that match this text" }),
        after: dateText("Only comments after this date, as ISO 8601"),
        before: dateText("Only comments before this date, as ISO 8601"),
        author: idList("Only comments of these user IDs"),
        authorExclude: idList("No comments of these user IDs"),
        authorEmail: z.string().meta({ description: "Only comments with this author email" }),
        exclude: idList("No comments with these IDs"),
        include: idList("Only comments with these IDs"),
        offset: z.number().int().min(0).meta({ description: "Skip this number of comments" }),
        order: z.enum(ORDERS).meta(orderMeta),
        orderby: z.enum(COMMENT_ORDERBY).meta({ title: "Order By", ...commentOrderbyMeta }),
        parent: idList("Only replies to these comment IDs"),
        parentExclude: idList("No replies to these comment IDs"),
        post: idList("Only comments on these post IDs"),
        status: z.enum(COMMENT_FILTER_STATUSES).meta(
          opts({
            approve: ["Approved", "Comments that readers see. This is the default"],
            hold: ["Hold", "Comments that wait for a moderator"],
            spam: ["Spam", "Comments that are marked as spam"],
            trash: ["Trash", "Comments in the trash"],
            all: ["All", "Any status"],
          }),
        ),
        type: z.string().meta({ description: "Only comments of this type, such as comment" }),
        password: z.string().meta({ description: "The password of a protected post" }),
      })
      .partial()
      .default({})
      .meta({ ...on({ comment: ["getAll"] }), title: "Filters" }),

    // media
    mediaFields: z
      .object({
        title: z.string(),
        caption: z.string(),
        description: z.string(),
        altText: z.string().meta({ description: "The alternative text of the image" }),
        slug: z.string(),
        status: z.enum(CONTENT_STATUSES).meta(statusMeta),
        date: dateText("The date in the site time zone, as ISO 8601"),
        dateGmt: z
          .string()
          .meta({ title: "Date GMT", description: "The date in GMT, as ISO 8601" }),
        author: z.string().meta({ description: "The ID of the author" }),
        post: z.string().meta({
          title: "Post ID",
          description: "The ID of the post that the item is attached to",
        }),
        commentStatus: z.enum(OPEN_CLOSED).meta(openClosedMeta),
        pingStatus: z.enum(OPEN_CLOSED).meta(openClosedMeta),
        template: z.string(),
        meta: metaField,
      })
      .partial()
      .default({})
      .meta({ ...on({ media: ["create", "update"] }), title: "Additional Fields" }),
    binaryPropertyName: z
      .string()
      .default("data")
      .meta({
        ...on({ media: ["create"] }),
        title: "Binary Property",
        description: "The property of the input that has the file",
      }),
    fileName: z
      .string()
      .optional()
      .meta({
        ...on({ media: ["create"] }),
        description: "The name of the file in WordPress. Empty: the name of the input file",
      }),
    mediaFilters: z
      .object({
        search: z.string().meta({ description: "Only items that match this text" }),
        after: dateText("Only items after this date, as ISO 8601"),
        before: dateText("Only items before this date, as ISO 8601"),
        modifiedAfter: dateText("Only items changed after this date, as ISO 8601"),
        modifiedBefore: dateText("Only items changed before this date, as ISO 8601"),
        author: idList("Only items of these author IDs"),
        authorExclude: idList("No items of these author IDs"),
        exclude: idList("No items with these IDs"),
        include: idList("Only items with these IDs"),
        offset: z.number().int().min(0).meta({ description: "Skip this number of items" }),
        order: z.enum(ORDERS).meta(orderMeta),
        orderby: z.enum(POST_ORDERBY).meta({ title: "Order By", ...postOrderbyMeta }),
        parent: idList("Only items attached to these post IDs"),
        parentExclude: idList("No items attached to these post IDs"),
        searchColumns: z.string().meta({
          description:
            "Columns for the search, with commas: post_title, post_content, post_excerpt",
        }),
        slug: z.string().meta({ description: "Only items with these slugs, with commas between" }),
        status: z.string().meta({
          description:
            "Statuses with commas between: inherit, private, trash. The default is inherit",
        }),
        mediaType: z.enum(MEDIA_TYPES).meta(
          opts({
            image: ["Image", "Image files"],
            video: ["Video", "Video files"],
            text: ["Text", "Text files"],
            application: ["Application", "Application files, such as PDF"],
            audio: ["Audio", "Audio files"],
          }),
        ),
        mimeType: z
          .string()
          .meta({ description: "Only items with this MIME type, such as image/png" }),
      })
      .partial()
      .default({})
      .meta({ ...on({ media: ["getAll"] }), title: "Filters" }),

    // reusable block
    blockFields: z
      .object({
        title: z.string(),
        content: z.string().meta({ ui: "code", description: "The content as HTML or blocks" }),
        slug: z.string(),
        status: z.enum(CONTENT_STATUSES).meta(statusMeta),
        date: dateText("The date in the site time zone, as ISO 8601"),
        dateGmt: z
          .string()
          .meta({ title: "Date GMT", description: "The date in GMT, as ISO 8601" }),
        password: z.string().meta({ description: "A password that protects the block" }),
        template: z.string(),
        patternSyncStatus: z.enum(["synced", "unsynced"]).meta({
          title: "Sync Status",
          ...opts({
            synced: ["Synced", "A change of the block shows in all places"],
            unsynced: ["Not Synced", "Each place has its own copy"],
          }),
        }),
        patternCategories: idList("The IDs of the pattern categories").meta({
          title: "Pattern Category IDs",
        }),
        meta: metaField,
      })
      .partial()
      .default({})
      .meta({ ...on({ block: ["create", "update"] }), title: "Additional Fields" }),
    blockFilters: z
      .object({
        search: z.string().meta({ description: "Only blocks that match this text" }),
        after: dateText("Only blocks after this date, as ISO 8601"),
        before: dateText("Only blocks before this date, as ISO 8601"),
        modifiedAfter: dateText("Only blocks changed after this date, as ISO 8601"),
        modifiedBefore: dateText("Only blocks changed before this date, as ISO 8601"),
        exclude: idList("No blocks with these IDs"),
        include: idList("Only blocks with these IDs"),
        offset: z.number().int().min(0).meta({ description: "Skip this number of blocks" }),
        order: z.enum(ORDERS).meta(orderMeta),
        orderby: z.enum(POST_ORDERBY).meta({ title: "Order By", ...postOrderbyMeta }),
        searchColumns: z.string().meta({
          description:
            "Columns for the search, with commas: post_title, post_content, post_excerpt",
        }),
        slug: z.string().meta({ description: "Only blocks with these slugs, with commas between" }),
        status: z.string().meta({
          description:
            "Statuses with commas between: publish, future, draft, pending, private, trash, any. The default is publish",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ block: ["getAll"] }), title: "Filters" }),

    // revision
    revisionFilters: z
      .object({
        search: z.string().meta({ description: "Only revisions that match this text" }),
        exclude: idList("No revisions with these IDs"),
        include: idList("Only revisions with these IDs"),
        offset: z.number().int().min(0).meta({ description: "Skip this number of revisions" }),
        order: z.enum(ORDERS).meta(orderMeta),
        orderby: z.enum(REVISION_ORDERBY).meta({ title: "Order By", ...revisionOrderbyMeta }),
      })
      .partial()
      .default({})
      .meta({ ...on({ postRevision: ["getAll"] }), title: "Filters" }),

    // plugin
    pluginFilters: z
      .object({
        search: z.string().meta({ description: "Only plugins that match this text" }),
        status: z.string().meta({
          description: "Only plugins with these statuses, with commas between: active, inactive",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ plugin: ["getAll"] }), title: "Filters" }),

    // settings
    settingsFields: z
      .object({
        title: z.string().meta({ description: "The title of the site" }),
        description: z.string().meta({ description: "The tagline of the site" }),
        url: z.string().meta({ title: "URL", description: "The address of the site" }),
        email: z.string().meta({ description: "The admin email address" }),
        siteLogo: z.number().int().min(0).meta({ description: "The ID of the site logo image" }),
        siteIcon: z.number().int().min(0).meta({ description: "The ID of the site icon image" }),
        timezone: z.string().meta({ description: "A time zone, such as Europe/Paris" }),
        dateFormat: z.string().meta({ description: "A PHP date format, such as F j, Y" }),
        timeFormat: z.string().meta({ description: "A PHP time format, such as g:i a" }),
        startOfWeek: z.number().int().min(0).max(6).meta({
          description: "The first day of the week. 0 is Sunday",
        }),
        language: z.string().meta({ description: "The locale of the site, such as en_US" }),
        useSmilies: z.boolean().meta({ description: "Change text smileys to images" }),
        defaultCategory: z.number().int().meta({ description: "The ID of the default category" }),
        defaultPostFormat: z.string().meta({ description: "The default post format" }),
        postsPerPage: z.number().int().min(1).meta({ description: "The posts for each page" }),
        showOnFront: z.enum(SHOW_ON_FRONT).meta({
          title: "Show On Front",
          ...opts({
            posts: ["Latest Posts", "The front page shows the latest posts"],
            page: ["Static Page", "The front page shows a page"],
          }),
        }),
        pageOnFront: z.number().int().min(0).meta({ description: "The ID of the front page" }),
        pageForPosts: z.number().int().min(0).meta({ description: "The ID of the posts page" }),
        defaultPingStatus: z.enum(OPEN_CLOSED).meta(openClosedMeta),
        defaultCommentStatus: z.enum(OPEN_CLOSED).meta(openClosedMeta),
      })
      .partial()
      .default({})
      .meta({ ...on({ settings: ["update"] }), title: "Update Fields" }),

    // menu
    menuFields: z
      .object({
        description: z.string(),
        slug: z.string(),
        locations: z.string().meta({
          description: "Menu locations with commas between. The menu is used there",
        }),
        autoAdd: z.boolean().meta({ description: "Add new top level pages to the menu" }),
        meta: metaField,
      })
      .partial()
      .default({})
      .meta({ ...on({ menu: ["create", "update"] }), title: "Additional Fields" }),
    menuItemFields: z
      .object({
        title: z.string(),
        type: z.string().meta({
          description: "The type: custom, post_type, post_type_archive, taxonomy",
        }),
        object: z.string().meta({
          description: "The object type, such as page, post, category, or custom",
        }),
        objectId: z.string().meta({
          title: "Object ID",
          description: "The ID of the linked post or term",
        }),
        url: z.string().meta({ title: "URL", description: "The link of a custom item" }),
        menus: z.string().meta({ title: "Menu ID", description: "The ID of the menu" }),
        parent: z.string().meta({ title: "Parent ID", description: "The ID of the parent item" }),
        menuOrder: z.number().int().meta({ description: "The position in the menu" }),
        target: z.enum(["_blank", "_self"]).meta({
          ...opts({
            _blank: ["New Tab", "Open the link in a new tab"],
            _self: ["Same Tab", "Open the link in the same tab"],
          }),
        }),
        classes: z.string().meta({ description: "CSS classes with commas between" }),
        xfn: z
          .string()
          .meta({ title: "XFN", description: "Link relationships with commas between" }),
        attrTitle: z.string().meta({ description: "The title attribute of the link" }),
        description: z.string(),
        status: z.enum(CONTENT_STATUSES).meta(statusMeta),
        meta: metaField,
      })
      .partial()
      .default({})
      .meta({ ...on({ menuItem: ["create", "update"] }), title: "Additional Fields" }),
    menuItemFilters: z
      .object({
        search: z.string().meta({ description: "Only items that match this text" }),
        after: dateText("Only items after this date, as ISO 8601"),
        before: dateText("Only items before this date, as ISO 8601"),
        modifiedAfter: dateText("Only items changed after this date, as ISO 8601"),
        modifiedBefore: dateText("Only items changed before this date, as ISO 8601"),
        exclude: idList("No items with these IDs"),
        include: idList("Only items with these IDs"),
        offset: z.number().int().min(0).meta({ description: "Skip this number of items" }),
        order: z.enum(ORDERS).meta(orderMeta),
        orderby: z.enum(PAGE_ORDERBY).meta({ title: "Order By", ...pageOrderbyMeta }),
        searchColumns: z.string().meta({
          description:
            "Columns for the search, with commas: post_title, post_content, post_excerpt",
        }),
        slug: z.string().meta({ description: "Only items with these slugs, with commas between" }),
        status: z.string().meta({
          description: "Statuses with commas between: publish, future, draft, pending, private",
        }),
        taxRelation: z.enum(["AND", "OR"]).meta({
          title: "Taxonomy Relation",
          ...opts({
            AND: ["And", "An item must match all taxonomy filters"],
            OR: ["Or", "An item must match one taxonomy filter"],
          }),
        }),
        menus: idList("Only items of these menu IDs"),
        menusExclude: idList("No items of these menu IDs"),
        menuOrder: z.number().int().meta({ description: "Only items with this menu order" }),
      })
      .partial()
      .default({})
      .meta({ ...on({ menuItem: ["getAll"] }), title: "Filters" }),

    // application password
    userId: z
      .string()
      .optional()
      .meta({
        ...on({ applicationPassword: ["create", "get", "getAll", "update", "delete"] }),
        title: "User ID",
        placeholder: "me",
        description: "The ID of the user, or me for the user of the credential",
        requiredWhenShown: true,
      }),
    uuid: z
      .string()
      .optional()
      .meta({
        ...on({ applicationPassword: ["get", "update", "delete"] }),
        title: "UUID",
        description: "The UUID of the application password",
        requiredWhenShown: true,
      }),
    applicationPasswordFields: z
      .object({
        name: z
          .string()
          .meta({ description: "The name of the application password. Create needs it" }),
        appId: z.string().meta({
          title: "App ID",
          description: "A UUID that names the app. WordPress shows it for the password",
        }),
      })
      .partial()
      .default({})
      .meta({ ...on({ applicationPassword: ["create", "update"] }), title: "Fields" }),

    // theme
    stylesheet: z
      .string()
      .optional()
      .meta({
        ...on({ theme: ["get"] }),
        placeholder: "twentytwentyfive",
        description: "The folder name of the theme (the stylesheet)",
        requiredWhenShown: true,
      }),
    themeStatus: z
      .string()
      .optional()
      .meta({
        ...on({ theme: ["getAll"] }),
        title: "Status",
        description: "Only themes with these statuses, with commas between: active, inactive",
      }),

    // search
    searchFilters: z
      .object({
        search: z.string().meta({ description: "Only results that match this text" }),
        type: z.enum(SEARCH_TYPES).meta(
          opts({
            post: ["Post", "Search the posts. This is the default"],
            term: ["Term", "Search the terms"],
            "post-format": ["Post Format", "Search the post formats"],
          }),
        ),
        subtype: z.string().meta({
          description:
            "Post types or taxonomies with commas between, such as post,page. any is all of them",
        }),
        exclude: idList("No results with these IDs"),
        include: idList("Only results with these IDs"),
      })
      .partial()
      .default({})
      .meta({ ...on({ search: ["getAll"] }), title: "Filters" }),

    // taxonomy
    taxonomyPostType: z
      .string()
      .optional()
      .meta({
        ...on({ taxonomy: ["getAll"] }),
        title: "Post Type",
        placeholder: "post",
        description: "Only the taxonomies of this post type",
      }),

    // delete
    force: z
      .boolean()
      .default(false)
      .meta({
        ...on({ post: ["delete"], page: ["delete"], comment: ["delete"], block: ["delete"] }),
        title: "Delete For Good",
        description:
          "Off: move the item to the trash. On: delete it for good. This cannot be undone",
      }),

    // lists
    returnAll: z.boolean().default(false).meta(isList),
    limit: z
      .number()
      .int()
      .min(1)
      .max(5000)
      .default(50)
      .meta({
        showWhen: isList.showWhen.map((rule) => ({ ...rule, returnAll: [false] })),
      }),
    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
  })
  .superRefine((config, context) => {
    const operations: readonly string[] = OPERATIONS_OF[config.resource];
    if (!operations.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}"`,
      });
    }
  });

export type WordPressConfig = z.output<typeof wordpressConfig>;
