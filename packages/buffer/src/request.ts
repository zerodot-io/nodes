// SPDX-License-Identifier: AGPL-3.0-only
import type { BufferRequest } from "./api";
import type { BufferConfig } from "./config";

// The queries and mutations follow the GraphQL schema of the Buffer API (api.buffer.com).

type Fields = Record<string, unknown>;

/** A trimmed text, or `undefined` for an empty text. */
const s = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** A list of texts from a text with commas or new lines between. */
const list = (text: string | undefined): string[] | undefined => {
  const items = text
    ?.split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
  return items && items.length > 0 ? items : undefined;
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || value === "") throw new Error(`"${name}" is needed to ${operation}`);
  return value;
};

const compact = (body: Fields): Fields =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

const parseJson = (text: string | undefined, name: string): unknown => {
  const value = s(text);
  if (value === undefined) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`"${name}" must be valid JSON`);
  }
};

const jsonObject = (text: string | undefined, name: string): Fields | undefined => {
  const value = parseJson(text, name);
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`"${name}" must be a JSON object`);
  }
  return value as Fields;
};

const jsonArray = (text: string | undefined, name: string): unknown[] | undefined => {
  const value = parseJson(text, name);
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error(`"${name}" must be a JSON array`);
  return value;
};

/** The assets of a post or a draft. The JSON field wins over the URL fields. */
function assetsOf(c: BufferConfig): unknown[] | undefined {
  const custom = jsonArray(c.assets, "assets");
  if (custom) return custom;
  const entries: unknown[] = [
    ...(list(c.imageUrls) ?? []).map((url) => ({ image: { url } })),
    ...(s(c.videoUrl) ? [{ video: { url: s(c.videoUrl) } }] : []),
  ];
  return entries.length > 0 ? entries : undefined;
}

/** Fields of the additional input go into the input and replace fields that are set. */
const withExtra = (input: Fields, c: BufferConfig): Fields => ({
  ...input,
  ...jsonObject(c.additionalInput, "additionalInput"),
});

// What to ask for. Only fields of the schema, so the answer has no surprises.

const ASSET = "id type mimeType source thumbnail status";
const TAG = "id name color colorName isLocked";
const POST = `
      id text status dueAt sentAt createdAt updatedAt channelId channelService externalLink
      shareMode schedulingType isCustomScheduled sharedNow via contentItemId ideaId
      notificationStatus allowedActions
      error { message supportUrl }
      author { id name email }
      tags { ${TAG} }
      assets { ${ASSET} }
      metadata { __typename ... on CommonPostMetadata { type } }
      metrics { type name value unit description }
      metricsUpdatedAt`;
const CONTENT_ITEM = `
      id title targetDate createdAt organizationId accountId allowedActions
      author { id name email }
      tags { ${TAG} }
      body {
        __typename
        ... on DraftContent { id text aiAssisted assets { ${ASSET} } }
        ... on PostContent { posts { ${POST} } }
      }`;
const CHANNEL = `
      id name displayName descriptor service serviceId type avatar externalLink timezone
      organizationId isLocked isDisconnected isQueuePaused isNew products scopes allowedActions
      postingSchedule { day paused times }
      postingGoal { goal periodStart periodEnd scheduledCount sentCount status }
      linkShortening { isEnabled }
      createdAt updatedAt`;
const ORGANIZATION = `
      id name ownerEmail channelCount
      members { totalCount }
      limits { channels ideas ideaGroups members postTemplates scheduledPosts tags }`;
const IDEA = `
      id groupId organizationId position createdAt updatedAt
      content {
        title text date aiAssisted services
        tags { id name color colorName }
        media { id url type alt thumbnailUrl size }
      }`;
const NOTE = `
      id text authorId createdAt updatedAt allowedActions
      author { id name email }
      annotations { type text content indices url serviceEntityId displayValue }`;
const AUDIO = "id title type duration displayArtist creatorUsername coverArtworkUrl previewUrl";
const SNIPPET = "id name text";
const TEMPLATE = "id title body description emoji visibility organizationId createdAt updatedAt";
const PAGE = "pageInfo { hasNextPage endCursor }";

// Builders

/** A query with a plain answer. */
const read = (
  name: string,
  inputType: string,
  fields: string,
  variables: Fields,
  pick?: string,
): BufferRequest => ({
  query: `query ($input: ${inputType}!) {\n  ${name}(input: $input) {${fields}\n  }\n}`,
  variables,
  result: name,
  pick,
});

/** A query with cursors. The node of each edge is the item. */
const readList = (
  name: string,
  inputType: string,
  fields: string,
  input: Fields,
): BufferRequest => ({
  query: `query ($first: Int, $after: String, $input: ${inputType}!) {\n  ${name}(first: $first, after: $after, input: $input) {\n    edges { cursor node {${fields}\n    } }\n    ${PAGE}\n  }\n}`,
  variables: { input },
  result: name,
  connection: true,
});

/** A query or a mutation with a union answer. A typed error becomes an error of the node. */
const union = (
  kind: "query" | "mutation",
  name: string,
  inputType: string,
  body: string,
  input: Fields,
  pick?: string,
): BufferRequest => ({
  query: `${kind} ($input: ${inputType}!) {\n  ${name}(input: $input) {\n    __typename${body}\n    ... on MutationError {\n      message\n    }\n  }\n}`,
  variables: { input },
  result: name,
  pick,
  typed: true,
});

const mutation = (name: string, inputType: string, body: string, input: Fields, pick?: string) =>
  union("mutation", name, inputType, body, input, pick);

/** The failure types of a content item carry a list of errors. */
const failure = (type: string) =>
  `\n    ... on ${type} {\n      message\n      errors { __typename ... on MutationError { message } }\n    }`;

const success = (type: string, fields: string) => `\n    ... on ${type} {${fields}\n    }`;

/** The input of a post for `createPost` and `editPost`. */
function postInput(c: BufferConfig, creating: boolean): Fields {
  const op = `${c.resource}.${c.operation}`;
  const dueAt = s(c.dueAt);
  const metadata = jsonObject(c.metadata, "metadata");
  const assets = assetsOf(c);
  const base: Fields = {
    text: s(c.text),
    dueAt,
    saveToDraft: c.saveToDraft ? true : undefined,
    aiAssisted: c.aiAssisted ? true : undefined,
    assets,
    metadata,
    tagIds: list(c.tagIds),
    ideaId: s(c.ideaId),
    draftId: s(c.draftId),
  };
  if (creating) {
    return withExtra(
      compact({
        ...base,
        channelId: need(s(c.channelId), "channelId", op),
        // `mode` and `schedulingType` are required by Buffer.
        mode: c.mode ?? (dueAt ? "customScheduled" : "addToQueue"),
        schedulingType: c.schedulingType ?? "automatic",
        needsApproval: c.needsApproval ? true : undefined,
      }),
      c,
    );
  }
  return withExtra(
    compact({
      ...base,
      id: need(s(c.postId), "postId", op),
      mode: c.mode,
      schedulingType: c.schedulingType,
      approvalChange: c.approvalChange,
    }),
    c,
  );
}

/** A draft with no channel. */
function draftInput(c: BufferConfig): Fields {
  return {
    text: c.text ?? "",
    aiAssisted: c.aiAssisted,
    assets: assetsOf(c) ?? [],
  };
}

/** The subject of a Note: a post or a content item. */
function subject(c: BufferConfig, op: string): Fields {
  const postId = s(c.postId);
  if (postId) return { postId };
  return { contentItemId: need(s(c.contentItemId), "postId or contentItemId", op) };
}

const lockedOf = (c: BufferConfig): boolean | undefined =>
  c.lockedFilter === "locked" ? true : c.lockedFilter === "unlocked" ? false : undefined;

/** The API call for one operation, without the network. */
export function buildRequest(c: BufferConfig): BufferRequest {
  const op = `${c.resource}.${c.operation}`;
  const organizationId = () => need(s(c.organizationId), "organizationId", op);
  const channelId = () => need(s(c.channelId), "channelId", op);
  const postId = () => need(s(c.postId), "postId", op);
  const contentItemId = () => need(s(c.contentItemId), "contentItemId", op);

  switch (op) {
    // account and organization
    case "account.get":
      return {
        query: `query {\n  account {\n    id email backupEmail name avatar timezone createdAt\n  }\n}`,
        result: "account",
      };
    case "organization.getAll":
      return {
        query: `query {\n  account {\n    organizations {${ORGANIZATION}\n    }\n  }\n}`,
        result: "account",
        pick: "organizations",
      };
    case "organization.getConfiguration":
      return read(
        "configuration",
        "ConfigurationInput",
        `
    channels { channelId channelType service }
    services { channelType service }`,
        { input: { organizationId: organizationId() } },
      );

    // channels
    case "channel.get":
      return read("channel", "ChannelInput", CHANNEL, { input: { id: channelId() } });
    case "channel.getAll":
      return read("channels", "ChannelsInput", CHANNEL, {
        input: {
          organizationId: organizationId(),
          filter: compact({ isLocked: lockedOf(c), product: s(c.product) }),
        },
      });
    case "channel.getDailyPostingLimits":
      return read(
        "dailyPostingLimits",
        "DailyPostingLimitsInput",
        "\n    channelId isAtLimit limit scheduled sent",
        {
          input: compact({
            channelIds: need(list(c.channelIds), "channelIds", op),
            date: s(c.dueAt),
          }),
        },
      );
    case "channel.shortenLink":
      return mutation(
        "shortenLink",
        "ShortenLinkInput",
        success("ShortenLinkSuccess", "\n      url longUrl"),
        { channelId: channelId(), url: need(s(c.url), "url", op) },
      );

    // posts
    case "post.create":
      return mutation(
        "createPost",
        "CreatePostInput",
        success("PostActionSuccess", `\n      post {${POST}\n      }`),
        postInput(c, true),
        "post",
      );
    case "post.get":
      return read("post", "PostInput", POST, { input: { id: postId() } });
    case "post.getAll": {
      const filter = compact({
        channelIds: list(c.channelIds),
        status: list(c.statuses),
        startDate: s(c.startDate),
        endDate: s(c.endDate),
        tagIds: list(c.tagIds),
      });
      const request = readList(
        "posts",
        "PostsInput",
        POST,
        withExtra(
          compact({
            organizationId: organizationId(),
            filter: Object.keys(filter).length > 0 ? filter : undefined,
            sort: c.sortField ? [{ field: c.sortField, direction: c.sortDirection }] : undefined,
          }),
          c,
        ),
      );
      return request;
    }
    case "post.update":
      return mutation(
        "editPost",
        "EditPostInput",
        success("PostActionSuccess", `\n      post {${POST}\n      }`),
        postInput(c, false),
        "post",
      );
    case "post.delete":
      return mutation("deletePost", "DeletePostInput", success("DeletePostSuccess", "\n      id"), {
        id: postId(),
      });
    case "post.publishNow":
      return mutation(
        "publishPostNow",
        "PublishPostNowInput",
        success("PostActionSuccess", `\n      post {${POST}\n      }`),
        { id: postId() },
        "post",
      );
    case "post.moveInQueue":
      return mutation(
        "movePostInQueue",
        "MovePostInQueueInput",
        success("PostActionSuccess", `\n      post {${POST}\n      }`),
        { id: postId(), position: c.position },
        "post",
      );
    case "post.getAggregatedMetrics": {
      const tags = list(c.tagIds);
      return read(
        "aggregatedPostMetrics",
        "AggregatedPostMetricsInput",
        "\n    metricsUpdatedAt\n    metrics { type name value unit description }",
        {
          input: compact({
            organizationId: organizationId(),
            startDateTime: need(s(c.startDate), "startDate", op),
            endDateTime: need(s(c.endDate), "endDate", op),
            channelIds: list(c.channelIds),
            tags: tags ? { in: tags } : undefined,
          }),
        },
      );
    }

    // ideas
    case "idea.create": {
      const media = (list(c.imageUrls) ?? []).map((url) => ({ url, type: "image" }));
      const groupId = s(c.groupId);
      const placeAfterId = s(c.placeAfterId);
      return mutation(
        "createIdea",
        "CreateIdeaInput",
        `\n    ... on Idea {${IDEA}\n    }\n    ... on IdeaResponse {\n      refreshIdeas\n      idea {${IDEA}\n      }\n    }`,
        withExtra(
          compact({
            organizationId: organizationId(),
            content: compact({
              title: s(c.title),
              text: s(c.text),
              date: s(c.dueAt),
              services: list(c.services),
              aiAssisted: c.aiAssisted ? true : undefined,
              media: media.length > 0 ? media : undefined,
            }),
            group: groupId || placeAfterId ? compact({ groupId, placeAfterId }) : undefined,
          }),
          c,
        ),
        "idea",
      );
    }
    case "idea.getAll": {
      const groupId = s(c.groupId);
      const tags = list(c.tagIds);
      const groupFilter = groupId
        ? { groups: [groupId] }
        : c.groupMembership
          ? { membership: c.groupMembership }
          : undefined;
      return readList(
        "ideas",
        "IdeasInput",
        IDEA,
        withExtra(
          compact({
            organizationId: organizationId(),
            groupFilter,
            tagsFilter: tags ? { in: tags } : undefined,
          }),
          c,
        ),
      );
    }
    case "idea.getGroups":
      return read("ideaGroups", "IdeaGroupsInput", "\n    id name isLocked", {
        input: { organizationId: organizationId() },
      });

    // tags
    case "tag.create":
      return mutation(
        "createTag",
        "CreateTagInput",
        success("TagActionSuccess", `\n      tag { ${TAG} }`),
        {
          organizationId: organizationId(),
          tag: { name: need(s(c.name), "name", op), color: need(s(c.color), "color", op) },
        },
        "tag",
      );
    case "tag.get":
      return read("tag", "TagByIdInput", `\n    ${TAG}`, {
        input: { id: need(s(c.tagId), "tagId", op) },
      });
    case "tag.getAll": {
      const isLocked = lockedOf(c);
      return readList(
        "tagsV2",
        "TagsInput",
        `\n      ${TAG}`,
        compact({
          organizationId: organizationId(),
          filter: isLocked === undefined ? undefined : { isLocked },
        }),
      );
    }
    case "tag.update":
      return mutation(
        "updateTag",
        "UpdateTagInput",
        success("TagActionSuccess", `\n      tag { ${TAG} }`),
        {
          id: need(s(c.tagId), "tagId", op),
          // Buffer replaces both values, so both are needed.
          tag: { name: need(s(c.name), "name", op), color: need(s(c.color), "color", op) },
        },
        "tag",
      );
    case "tag.delete":
      return mutation(
        "deleteTag",
        "DeleteTagInput",
        success("DeleteTagActionSuccess", "\n      id"),
        { id: need(s(c.tagId), "tagId", op) },
      );

    // content items
    case "contentItem.create":
      return mutation(
        "createContentItem",
        "CreateContentItemInput",
        success("CreateContentItemSuccess", `\n      content {${CONTENT_ITEM}\n      }`) +
          failure("CreateContentItemFailure"),
        withExtra(
          compact({
            organizationId: organizationId(),
            posts: need(jsonArray(c.posts, "posts"), "posts", op),
            tagIds: list(c.tagIds),
            targetDate: s(c.targetDate),
            title: s(c.title),
          }),
          c,
        ),
        "content",
      );
    case "contentItem.createDraft":
      return mutation(
        "createContentItemDraft",
        "CreateContentItemDraftInput",
        success("CreateContentItemDraftSuccess", `\n      contentItem {${CONTENT_ITEM}\n      }`) +
          failure("CreateContentItemDraftFailure"),
        withExtra(
          compact({
            organizationId: organizationId(),
            draft: draftInput(c),
            tagIds: list(c.tagIds),
            targetDate: s(c.targetDate),
            title: s(c.title),
          }),
          c,
        ),
        "contentItem",
      );
    case "contentItem.get":
      return read("contentItem", "ContentItemInput", CONTENT_ITEM, {
        input: { id: contentItemId() },
      });
    case "contentItem.getAll": {
      const tags = list(c.tagIds);
      const filter = compact({
        contentStatus: s(c.contentStatus),
        tags: tags ? { in: tags } : undefined,
      });
      return readList(
        "contentItems",
        "ContentItemsInput",
        CONTENT_ITEM,
        withExtra(
          compact({
            organizationId: organizationId(),
            filter: Object.keys(filter).length > 0 ? filter : undefined,
            sort: [{ field: "createdAt", direction: c.sortDirection }],
          }),
          c,
        ),
      );
    }
    case "contentItem.update":
      return mutation(
        "updateContentItem",
        "UpdateContentItemInput",
        success("UpdateContentItemSuccess", `\n      contentItem {${CONTENT_ITEM}\n      }`) +
          failure("UpdateContentItemFailure"),
        withExtra(
          compact({ id: contentItemId(), title: s(c.title), targetDate: s(c.targetDate) }),
          c,
        ),
        "contentItem",
      );
    case "contentItem.updateDraft":
      return mutation(
        "updateContentItemDraft",
        "UpdateContentItemDraftInput",
        success("UpdateContentItemDraftSuccess", `\n      contentItem {${CONTENT_ITEM}\n      }`) +
          failure("UpdateContentItemDraftFailure"),
        withExtra(
          compact({
            id: contentItemId(),
            draft: draftInput(c),
            tagIds: list(c.tagIds),
            targetDate: s(c.targetDate),
          }),
          c,
        ),
        "contentItem",
      );
    case "contentItem.promoteDraft":
      return mutation(
        "promoteContentItemDraftToPosts",
        "PromoteContentItemDraftToPostsInput",
        success(
          "PromoteContentItemDraftToPostsSuccess",
          `\n      contentItem {${CONTENT_ITEM}\n      }`,
        ) + failure("PromoteContentItemDraftToPostsFailure"),
        withExtra(
          compact({
            id: contentItemId(),
            posts: need(jsonArray(c.posts, "posts"), "posts", op),
            tagIds: list(c.tagIds),
          }),
          c,
        ),
        "contentItem",
      );
    case "contentItem.delete":
      return mutation(
        "deleteContentItem",
        "DeleteContentItemInput",
        `\n    ... on EmptySuccess {\n      __typename\n    }${failure("DeleteContentItemFailure")}`,
        { id: contentItemId() },
      );
    case "contentItem.addPost":
      return mutation(
        "addPostToContentItem",
        "AddPostToContentItemInput",
        success(
          "AddPostToContentItemSuccess",
          `\n      contentItem {${CONTENT_ITEM}\n      }\n      post {${POST}\n      }`,
        ),
        { id: contentItemId(), postId: postId() },
      );
    case "contentItem.removePost":
      return mutation(
        "removePostFromContentItem",
        "RemovePostFromContentItemInput",
        success(
          "RemovePostFromContentItemSuccess",
          `\n      contentItem {${CONTENT_ITEM}\n      }\n      post {${POST}\n      }`,
        ),
        { id: contentItemId(), postId: postId() },
      );

    // notes
    case "note.create":
      return mutation(
        "createCollaborationNote",
        "CreateCollaborationNoteInput",
        success("CreateCollaborationNoteSuccess", `\n      edge { cursor node {${NOTE}\n      } }`),
        withExtra({ subject: subject(c, op), text: need(s(c.text), "text", op) }, c),
        "edge.node",
      );
    case "note.getAll":
      return readList("collaborationNotes", "CollaborationNotesInput", NOTE, {
        subject: subject(c, op),
      });
    case "note.update":
      return mutation(
        "updateCollaborationNote",
        "UpdateCollaborationNoteInput",
        success("UpdateCollaborationNoteSuccess", `\n      note {${NOTE}\n      }`),
        withExtra(
          { noteId: need(s(c.noteId), "noteId", op), text: need(s(c.text), "text", op) },
          c,
        ),
        "note",
      );
    case "note.delete":
      return mutation(
        "deleteCollaborationNote",
        "DeleteCollaborationNoteInput",
        success("DeleteCollaborationNoteSuccess", "\n      noteId"),
        { noteId: need(s(c.noteId), "noteId", op) },
      );

    // team members
    case "teamMember.getAll": {
      const channel = s(c.channelId);
      return readList(
        "selectableTeamMembers",
        "SelectableTeamMembersInput",
        "\n      id name email avatar urn isLocked",
        compact({
          scope: channel ? { channelId: channel } : { organizationId: organizationId() },
          search: s(c.search),
        }),
      );
    }

    // snippets
    case "snippet.create":
      return mutation(
        "createSnippet",
        "CreateSnippetInput",
        success("CreateSnippetSuccess", `\n      snippet { ${SNIPPET} }`),
        {
          organizationId: organizationId(),
          name: need(s(c.name), "name", op),
          text: need(s(c.text), "text", op),
        },
        "snippet",
      );
    case "snippet.getAll":
      return readList("snippets", "SnippetsInput", `\n      ${SNIPPET}`, {
        organizationId: organizationId(),
      });
    case "snippet.update":
      return mutation(
        "updateSnippet",
        "UpdateSnippetInput",
        success("UpdateSnippetSuccess", `\n      snippet { ${SNIPPET} }`),
        {
          id: need(s(c.snippetId), "snippetId", op),
          organizationId: organizationId(),
          // Buffer replaces both values, so both are needed.
          name: need(s(c.name), "name", op),
          text: need(s(c.text), "text", op),
        },
        "snippet",
      );
    case "snippet.delete":
      return mutation(
        "deleteSnippet",
        "DeleteSnippetInput",
        success("DeleteSnippetSuccess", "\n      id"),
        { id: need(s(c.snippetId), "snippetId", op), organizationId: organizationId() },
      );

    // post templates
    case "template.create":
      return mutation(
        "createPostTemplate",
        "CreatePostTemplateInput",
        success("CreatePostTemplateSuccess", `\n      postTemplate { ${TEMPLATE} }`),
        withExtra(
          compact({
            organizationId: organizationId(),
            title: need(s(c.title), "title", op),
            body: need(s(c.body), "body", op),
            // The API refuses an empty description.
            description: need(s(c.description), "description", op),
            emoji: s(c.emoji),
            visibility: c.visibility,
          }),
          c,
        ),
        "postTemplate",
      );
    case "template.get":
      return read("postTemplate", "PostTemplateInput", `\n    ${TEMPLATE}`, {
        input: { id: need(s(c.templateId), "templateId", op) },
      });
    case "template.getAll":
      return readList(
        "postTemplates",
        "PostTemplatesInput",
        `\n      ${TEMPLATE}`,
        compact({
          organizationId: organizationId(),
          filter: c.visibility ? { visibility: c.visibility } : undefined,
        }),
      );
    case "template.update":
      return mutation(
        "updatePostTemplate",
        "UpdatePostTemplateInput",
        success("UpdatePostTemplateSuccess", `\n      postTemplate { ${TEMPLATE} }`),
        withExtra(
          compact({
            id: need(s(c.templateId), "templateId", op),
            title: s(c.title),
            body: s(c.body),
            description: s(c.description),
            emoji: s(c.emoji),
            visibility: c.visibility,
          }),
          c,
        ),
        "postTemplate",
      );
    case "template.delete":
      return mutation(
        "deletePostTemplate",
        "DeletePostTemplateInput",
        "\n    ... on EmptySuccess {\n      __typename\n    }",
        { id: need(s(c.templateId), "templateId", op) },
      );

    // assets
    case "asset.getAll":
      return readList("assets", "AssetsInput", `\n      ${ASSET}`, {
        organizationId: organizationId(),
        ids: need(list(c.assetIds), "assetIds", op),
      });

    // Pinterest boards
    case "pinterestBoard.create":
      return mutation(
        "createPinterestBoard",
        "CreatePinterestBoardInput",
        success(
          "CreatePinterestBoardSuccess",
          "\n      board { id serviceId name description url avatar isShared }",
        ),
        withExtra(
          compact({
            channelId: channelId(),
            name: need(s(c.name), "name", op),
            description: s(c.description),
          }),
          c,
        ),
        "board",
      );
    case "pinterestBoard.refresh":
      return mutation(
        "refreshPinterestBoards",
        "RefreshPinterestBoardsInput",
        success(
          "RefreshPinterestBoardsSuccess",
          "\n      boards { id serviceId name description url avatar isShared }",
        ),
        { channelId: channelId() },
        "boards",
      );

    // Instagram audio
    case "instagramAudio.get":
      return union(
        "query",
        "instagramAudio",
        "InstagramAudioInput",
        success("InstagramAudioSuccess", `\n      audio { ${AUDIO} }`),
        { channelId: channelId(), audioId: need(s(c.audioId), "audioId", op) },
        "audio",
      );
    case "instagramAudio.search":
      return union(
        "query",
        "searchInstagramAudio",
        "SearchInstagramAudioInput",
        success("SearchInstagramAudioSuccess", `\n      audio { ${AUDIO} }`),
        {
          channelId: channelId(),
          audioType: c.audioType,
          query: need(s(c.query), "query", op),
        },
        "audio",
      );
    case "instagramAudio.getTrending":
      return union(
        "query",
        "trendingInstagramAudio",
        "TrendingInstagramAudioInput",
        success("SearchInstagramAudioSuccess", `\n      audio { ${AUDIO} }`),
        { channelId: channelId(), audioType: c.audioType },
        "audio",
      );
    case "instagramAudio.getCatalog":
      return union(
        "query",
        "instagramAudioCatalog",
        "InstagramAudioCatalogInput",
        success(
          "InstagramAudioCatalogSuccess",
          `\n      failedAudioTypes\n      audio { ${AUDIO} }`,
        ),
        { channelId: channelId() },
      );
    case "instagramAudio.searchCatalog":
      return union(
        "query",
        "searchInstagramAudioCatalog",
        "SearchInstagramAudioCatalogInput",
        success(
          "InstagramAudioCatalogSuccess",
          `\n      failedAudioTypes\n      audio { ${AUDIO} }`,
        ),
        { channelId: channelId(), query: need(s(c.query), "query", op) },
      );
  }
  throw new Error(`Unknown Buffer operation "${op}"`);
}
