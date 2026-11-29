// SPDX-License-Identifier: AGPL-3.0-only
import type { Call, Query } from "./api";
import type { ContentfulConfig } from "./config";

export const VERSION_HEADER = "X-Contentful-Version";

export type ContentfulRequest = {
  call: Call;
  /** A list: the node follows the pages. */
  list?: true;
  /** A sync: the node follows the sync pages. */
  sync?: true;
  /**
   * The call needs a version. If the config has no version, the node gets this path first, and
   * sends `sys.version` of the answer in the `X-Contentful-Version` header.
   */
  versionPath?: string;
  /** The call sends a file. The node reads this binary property of the input. */
  upload?: { property: string };
};

export const csv = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) {
    throw new Error(`Contentful ${operation} needs "${name}"`);
  }
  return value;
};

/** An ID goes in a path, so it must be safe there: letters, digits, "_", "-", and "." only. */
const id = (value: string | undefined, name: string, operation: string): string => {
  const text = need(value, name, operation).trim();
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(text) || /^\.+$/.test(text)) {
    throw new Error(`Contentful ${operation}: "${name}" is not an ID`);
  }
  return text;
};

/** An object without the keys that have no value. */
const compact = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(body).filter(
      ([, value]) =>
        value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0),
    ),
  );

/** A JSON text that must be an object, or a list. */
function jsonOf(
  text: string | undefined,
  kind: "object",
  name: string,
  op: string,
): Record<string, unknown>;
function jsonOf(text: string | undefined, kind: "array", name: string, op: string): unknown[];
function jsonOf(
  text: string | undefined,
  kind: "object" | "array",
  name: string,
  op: string,
): Record<string, unknown> | unknown[] {
  const source = need(text, name, op);
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    throw new Error(`Contentful ${op}: "${name}" is not valid JSON`);
  }
  const isArray = Array.isArray(value);
  if (kind === "array" ? !isArray : isArray || typeof value !== "object" || value === null) {
    throw new Error(`Contentful ${op}: "${name}" must be a JSON ${kind}`);
  }
  return value as Record<string, unknown> | unknown[];
}

/** The search parameters of a list. A name has letters, digits, ".", "_", "-", "[" and "]" only. */
function searchParamsOf(params: Record<string, string> | undefined, op: string): Query {
  const query: Query = {};
  for (const [key, value] of Object.entries(params ?? {})) {
    const name = key.trim();
    if (name === "") continue;
    if (!/^[A-Za-z0-9_.[\]-]+$/.test(name)) {
      throw new Error(`Contentful ${op}: "${key}" is not a name of a search parameter`);
    }
    query[name] = value;
  }
  return query;
}

const space = (c: ContentfulConfig, op: string) => `/spaces/${id(c.spaceId, "spaceId", op)}`;
const base = (c: ContentfulConfig, op: string) =>
  `${space(c, op)}/environments/${id(c.environmentId || "master", "environmentId", op)}`;
const link = (linkType: string, linkId: string) => ({
  sys: { type: "Link", linkType, id: linkId },
});
const versionHeaders = (c: ContentfulConfig): Record<string, string> =>
  c.version === undefined ? {} : { [VERSION_HEADER]: String(c.version) };

/** A call that changes a version. If the config has no version, the node gets it. */
const versionedCall = (
  c: ContentfulConfig,
  call: Call,
  versionPath: string,
): ContentfulRequest => ({
  call: { ...call, headers: { ...call.headers, ...versionHeaders(c) } },
  ...(c.version === undefined ? { versionPath } : {}),
});

/** The metadata object of an entry or an asset. It has the tags. */
const metadataOf = (tagIds: string | undefined) => {
  const tags = csv(tagIds).map((tag) => link("Tag", tag));
  return tags.length > 0 ? { tags } : undefined;
};

/** The Contentful call for one operation, without the network. */
export function buildRequest(c: ContentfulConfig): ContentfulRequest {
  return c.source === "management" ? buildManagement(c) : buildRead(c);
}

function buildRead(c: ContentfulConfig): ContentfulRequest {
  const op = `${c.source}.${c.resource}.${c.operation}`;
  const get = (path: string, query?: Query): ContentfulRequest => ({
    call: { method: "GET", path, query },
  });

  switch (`${c.resource}.${c.operation}`) {
    case "entry.get":
      return get(`${base(c, op)}/entries/${id(c.entryId, "entryId", op)}`, {
        locale: c.locale?.trim(),
        include: c.include,
      });
    case "entry.getAll": {
      const f = c.entryFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: `${base(c, op)}/entries`,
          query: {
            ...searchParamsOf(f.searchParams, op),
            content_type: f.contentType?.trim(),
            select: csv(f.select).join(","),
            include: f.include,
            locale: f.locale?.trim(),
            order: csv(f.order).join(","),
            links_to_entry: f.linksToEntry?.trim(),
            links_to_asset: f.linksToAsset?.trim(),
            query: f.query,
            skip: f.skip,
          },
        },
      };
    }
    case "asset.get":
      return get(`${base(c, op)}/assets/${id(c.assetId, "assetId", op)}`, {
        locale: c.locale?.trim(),
      });
    case "asset.getAll": {
      const f = c.assetFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: `${base(c, op)}/assets`,
          query: {
            ...searchParamsOf(f.searchParams, op),
            select: csv(f.select).join(","),
            locale: f.locale?.trim(),
            order: csv(f.order).join(","),
            mimetype_group: f.mimetypeGroup,
            query: f.query,
            skip: f.skip,
          },
        },
      };
    }
    case "contentType.get":
      return get(`${base(c, op)}/content_types/${id(c.contentTypeId, "contentTypeId", op)}`);
    case "contentType.getAll":
    case "tag.getAll": {
      const f = c.listFilters;
      const path = c.resource === "tag" ? "tags" : "content_types";
      return {
        list: true,
        call: {
          method: "GET",
          path: `${base(c, op)}/${path}`,
          query: {
            ...searchParamsOf(f.searchParams, op),
            select: csv(f.select).join(","),
            order: csv(f.order).join(","),
            skip: f.skip,
          },
        },
      };
    }
    case "locale.getAll":
      return { list: true, call: { method: "GET", path: `${base(c, op)}/locales` } };
    case "space.get":
      return get(space(c, op));
    case "tag.get":
      return get(`${base(c, op)}/tags/${id(c.tagId, "tagId", op)}`);
    case "sync.initial":
      return {
        sync: true,
        call: {
          method: "GET",
          path: `${base(c, op)}/sync`,
          query: {
            initial: true,
            type: c.syncType === "all" ? undefined : c.syncType,
            content_type: c.syncType === "Entry" ? c.syncContentType?.trim() : undefined,
          },
        },
      };
    case "sync.next":
      return {
        sync: true,
        call: {
          method: "GET",
          path: `${base(c, op)}/sync`,
          query: { sync_token: need(c.syncToken, "syncToken", op).trim() },
        },
      };
  }
  throw new Error(`Unknown Contentful operation "${op}"`);
}

/** The body of an asset. The file has a locale code as key. */
function assetBody(c: ContentfulConfig, op: string): Record<string, unknown> {
  const f = c.assetFields;
  const locale = id(c.locale || "en-US", "locale", op);
  const field = (value: string | undefined) => (value ? { [locale]: value } : undefined);
  const uploadId = f.uploadId?.trim();
  const fileUrl = f.fileUrl?.trim();
  if (uploadId && fileUrl) {
    throw new Error(`Contentful ${op}: set "uploadId" or "fileUrl", not both`);
  }
  let file: Record<string, unknown> | undefined;
  if (uploadId || fileUrl) {
    file = {
      [locale]: {
        fileName: need(f.fileName, "fileName", op).trim(),
        contentType: need(f.contentType, "contentType", op).trim(),
        ...(uploadId ? { uploadFrom: link("Upload", id(uploadId, "uploadId", op)) } : {}),
        ...(fileUrl ? { upload: fileUrl } : {}),
      },
    };
  }
  return compact({
    fields: compact({ title: field(f.title), description: field(f.description), file }),
    metadata: metadataOf(c.tagIds),
  });
}

function buildManagement(c: ContentfulConfig): ContentfulRequest {
  const op = `management.${c.resource}.${c.operation}`;
  const get = (path: string): ContentfulRequest => ({ call: { method: "GET", path } });
  const del = (path: string): ContentfulRequest => ({ call: { method: "DELETE", path } });

  switch (`${c.resource}.${c.operation}`) {
    // entry
    case "entry.create": {
      const body = compact({
        fields: c.fieldsJson ? jsonOf(c.fieldsJson, "object", "fieldsJson", op) : {},
        metadata: metadataOf(c.tagIds),
      });
      const headers = {
        "X-Contentful-Content-Type": id(c.contentTypeId, "contentTypeId", op),
      };
      const entryId = c.entryId?.trim();
      return entryId
        ? {
            call: {
              method: "PUT",
              path: `${base(c, op)}/entries/${id(entryId, "entryId", op)}`,
              body,
              headers,
            },
          }
        : { call: { method: "POST", path: `${base(c, op)}/entries`, body, headers } };
    }
    case "entry.get":
      return get(`${base(c, op)}/entries/${id(c.entryId, "entryId", op)}`);
    case "entry.getAll": {
      const f = c.entryFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: `${base(c, op)}/entries`,
          query: {
            ...searchParamsOf(f.searchParams, op),
            content_type: f.contentType?.trim(),
            select: csv(f.select).join(","),
            include: f.include,
            locale: f.locale?.trim(),
            order: csv(f.order).join(","),
            links_to_entry: f.linksToEntry?.trim(),
            links_to_asset: f.linksToAsset?.trim(),
            query: f.query,
            skip: f.skip,
          },
        },
      };
    }
    case "entry.update": {
      const path = `${base(c, op)}/entries/${id(c.entryId, "entryId", op)}`;
      const body = compact({
        fields: jsonOf(c.fieldsJson, "object", "fieldsJson", op),
        metadata: metadataOf(c.tagIds),
      });
      return versionedCall(c, { method: "PUT", path, body }, path);
    }
    case "entry.delete":
      return del(`${base(c, op)}/entries/${id(c.entryId, "entryId", op)}`);
    case "entry.publish":
    case "entry.unpublish":
    case "entry.archive":
    case "entry.unarchive": {
      const entity = `${base(c, op)}/entries/${id(c.entryId, "entryId", op)}`;
      return stateCall(c, entity, c.operation);
    }

    // asset
    case "asset.create": {
      const body = assetBody(c, op);
      const assetId = c.assetId?.trim();
      return assetId
        ? {
            call: {
              method: "PUT",
              path: `${base(c, op)}/assets/${id(assetId, "assetId", op)}`,
              body,
            },
          }
        : { call: { method: "POST", path: `${base(c, op)}/assets`, body } };
    }
    case "asset.get":
      return get(`${base(c, op)}/assets/${id(c.assetId, "assetId", op)}`);
    case "asset.getAll": {
      const f = c.assetFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: `${base(c, op)}/assets`,
          query: {
            ...searchParamsOf(f.searchParams, op),
            select: csv(f.select).join(","),
            locale: f.locale?.trim(),
            order: csv(f.order).join(","),
            mimetype_group: f.mimetypeGroup,
            query: f.query,
            skip: f.skip,
          },
        },
      };
    }
    case "asset.update": {
      const path = `${base(c, op)}/assets/${id(c.assetId, "assetId", op)}`;
      return versionedCall(c, { method: "PUT", path, body: assetBody(c, op) }, path);
    }
    case "asset.delete":
      return del(`${base(c, op)}/assets/${id(c.assetId, "assetId", op)}`);
    case "asset.process": {
      const entity = `${base(c, op)}/assets/${id(c.assetId, "assetId", op)}`;
      const locale = id(c.locale || "en-US", "locale", op);
      return versionedCall(c, { method: "PUT", path: `${entity}/files/${locale}/process` }, entity);
    }
    case "asset.publish":
    case "asset.unpublish":
    case "asset.archive":
    case "asset.unarchive": {
      const entity = `${base(c, op)}/assets/${id(c.assetId, "assetId", op)}`;
      return stateCall(c, entity, c.operation);
    }

    // upload
    case "upload.create":
      return {
        upload: { property: need(c.binaryPropertyName, "binaryPropertyName", op).trim() },
        call: { method: "POST", path: `${base(c, op)}/uploads`, upload: true },
      };

    // content type
    case "contentType.create": {
      const body = compact({
        name: need(c.name, "name", op).trim(),
        description: c.description,
        displayField: c.displayField?.trim(),
        fields: c.contentTypeFields
          ? jsonOf(c.contentTypeFields, "array", "contentTypeFields", op)
          : [],
      });
      const contentTypeId = c.contentTypeId?.trim();
      return contentTypeId
        ? {
            call: {
              method: "PUT",
              path: `${base(c, op)}/content_types/${id(contentTypeId, "contentTypeId", op)}`,
              body: { ...body, fields: body.fields ?? [] },
            },
          }
        : {
            call: {
              method: "POST",
              path: `${base(c, op)}/content_types`,
              body: { ...body, fields: body.fields ?? [] },
            },
          };
    }
    case "contentType.get":
      return get(`${base(c, op)}/content_types/${id(c.contentTypeId, "contentTypeId", op)}`);
    case "contentType.getAll": {
      const f = c.listFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: `${base(c, op)}/content_types`,
          query: {
            ...searchParamsOf(f.searchParams, op),
            select: csv(f.select).join(","),
            order: csv(f.order).join(","),
            skip: f.skip,
          },
        },
      };
    }
    case "contentType.update": {
      const path = `${base(c, op)}/content_types/${id(c.contentTypeId, "contentTypeId", op)}`;
      const body = compact({
        name: need(c.name, "name", op).trim(),
        description: c.description,
        displayField: c.displayField?.trim(),
        fields: jsonOf(c.contentTypeFields, "array", "contentTypeFields", op),
      });
      return versionedCall(c, { method: "PUT", path, body }, path);
    }
    case "contentType.delete":
      return del(`${base(c, op)}/content_types/${id(c.contentTypeId, "contentTypeId", op)}`);
    case "contentType.activate":
    case "contentType.deactivate": {
      const entity = `${base(c, op)}/content_types/${id(c.contentTypeId, "contentTypeId", op)}`;
      return versionedCall(
        c,
        { method: c.operation === "activate" ? "PUT" : "DELETE", path: `${entity}/published` },
        entity,
      );
    }

    // environment
    case "environment.create": {
      const source = c.sourceEnvironmentId?.trim();
      return {
        call: {
          method: "PUT",
          path: `${space(c, op)}/environments/${id(c.environmentId, "environmentId", op)}`,
          body: { name: need(c.name, "name", op).trim() },
          headers: source
            ? { "X-Contentful-Source-Environment": id(source, "sourceEnvironmentId", op) }
            : {},
        },
      };
    }
    case "environment.get":
      return get(`${space(c, op)}/environments/${id(c.environmentId, "environmentId", op)}`);
    case "environment.getAll":
      return { list: true, call: { method: "GET", path: `${space(c, op)}/environments` } };
    case "environment.delete":
      return del(`${space(c, op)}/environments/${id(c.environmentId, "environmentId", op)}`);

    // locale
    case "locale.create":
      return {
        call: { method: "POST", path: `${base(c, op)}/locales`, body: localeBody(c, op) },
      };
    case "locale.get":
      return get(`${base(c, op)}/locales/${id(c.localeId, "localeId", op)}`);
    case "locale.getAll":
      return { list: true, call: { method: "GET", path: `${base(c, op)}/locales` } };
    case "locale.update": {
      const path = `${base(c, op)}/locales/${id(c.localeId, "localeId", op)}`;
      return versionedCall(c, { method: "PUT", path, body: localeBody(c, op) }, path);
    }
    case "locale.delete":
      return del(`${base(c, op)}/locales/${id(c.localeId, "localeId", op)}`);

    // tag
    case "tag.create": {
      const tagId = id(c.tagId, "tagId", op);
      return {
        call: {
          method: "PUT",
          path: `${base(c, op)}/tags/${tagId}`,
          body: tagBody(c, tagId, op),
        },
      };
    }
    case "tag.get":
      return get(`${base(c, op)}/tags/${id(c.tagId, "tagId", op)}`);
    case "tag.getAll": {
      const f = c.listFilters;
      return {
        list: true,
        call: {
          method: "GET",
          path: `${base(c, op)}/tags`,
          query: {
            ...searchParamsOf(f.searchParams, op),
            select: csv(f.select).join(","),
            order: csv(f.order).join(","),
            skip: f.skip,
          },
        },
      };
    }
    case "tag.update": {
      const tagId = id(c.tagId, "tagId", op);
      const path = `${base(c, op)}/tags/${tagId}`;
      // Contentful cannot change the visibility of a tag, so Update sends only the name.
      return versionedCall(c, { method: "PUT", path, body: tagBody(c, tagId, op, false) }, path);
    }
    case "tag.delete": {
      const path = `${base(c, op)}/tags/${id(c.tagId, "tagId", op)}`;
      return versionedCall(c, { method: "DELETE", path }, path);
    }

    // webhook
    case "webhook.create":
      return {
        call: {
          method: "POST",
          path: `${space(c, op)}/webhook_definitions`,
          body: webhookBody(c, op),
        },
      };
    case "webhook.get":
      return get(`${space(c, op)}/webhook_definitions/${id(c.webhookId, "webhookId", op)}`);
    case "webhook.getAll":
      return { list: true, call: { method: "GET", path: `${space(c, op)}/webhook_definitions` } };
    case "webhook.update": {
      const path = `${space(c, op)}/webhook_definitions/${id(c.webhookId, "webhookId", op)}`;
      return versionedCall(c, { method: "PUT", path, body: webhookBody(c, op) }, path);
    }
    case "webhook.delete":
      return del(`${space(c, op)}/webhook_definitions/${id(c.webhookId, "webhookId", op)}`);

    // space
    case "space.get":
      return get(space(c, op));
    case "space.getAll":
      return { list: true, call: { method: "GET", path: "/spaces" } };
  }
  throw new Error(`Unknown Contentful operation "${op}"`);
}

/** Publish, unpublish, archive, and unarchive an entry or an asset. All need a version. */
function stateCall(c: ContentfulConfig, entity: string, operation: string): ContentfulRequest {
  const route: Record<string, { method: "PUT" | "DELETE"; suffix: string }> = {
    publish: { method: "PUT", suffix: "published" },
    unpublish: { method: "DELETE", suffix: "published" },
    archive: { method: "PUT", suffix: "archived" },
    unarchive: { method: "DELETE", suffix: "archived" },
  };
  const step = route[operation];
  if (!step) throw new Error(`Unknown Contentful operation "${operation}"`);
  return versionedCall(c, { method: step.method, path: `${entity}/${step.suffix}` }, entity);
}

function localeBody(c: ContentfulConfig, op: string): Record<string, unknown> {
  const f = c.localeFields;
  return compact({
    name: need(c.name, "name", op).trim(),
    code: need(c.code, "code", op).trim(),
    fallbackCode: f.fallbackCode?.trim(),
    contentDeliveryApi: f.contentDeliveryApi,
    contentManagementApi: f.contentManagementApi,
    optional: f.optional,
  });
}

function tagBody(
  c: ContentfulConfig,
  tagId: string,
  op: string,
  withVisibility = true,
): Record<string, unknown> {
  return {
    name: need(c.name, "name", op).trim(),
    sys: withVisibility ? { id: tagId, visibility: c.tagVisibility } : { id: tagId },
  };
}

function webhookBody(c: ContentfulConfig, op: string): Record<string, unknown> {
  const f = c.webhookFields;
  const topics = csv(c.topics);
  if (topics.length === 0) throw new Error(`Contentful ${op} needs "topics"`);
  const headers = Object.entries(f.headers ?? {})
    .filter(([key]) => key.trim() !== "")
    .map(([key, value]) => ({ key: key.trim(), value }));
  return compact({
    name: need(c.name, "name", op).trim(),
    url: need(c.webhookUrl, "webhookUrl", op).trim(),
    topics,
    active: f.active,
    filters: f.filters ? jsonOf(f.filters, "array", "filters", op) : undefined,
    headers,
    httpBasicUsername: f.httpBasicUsername,
    httpBasicPassword: f.httpBasicPassword,
  });
}
