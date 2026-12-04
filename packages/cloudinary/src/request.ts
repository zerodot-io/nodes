// SPDX-License-Identifier: AGPL-3.0-only
import { appendIfPresent, type CloudinaryRequest, encodePublicId } from "./api";
import type { CloudinaryConfig } from "./config";

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Cloudinary API request for one operation, without the network. */
export function buildRequest(config: CloudinaryConfig): CloudinaryRequest {
  const op = `${config.resource}.${config.operation}`;
  const resourceType = config.resourceType;
  const deliveryType = config.deliveryType;

  switch (op) {
    case "asset.upload": {
      const file = text(config.file) ?? text(config.fileUrl) ?? text(config.fileBase64);
      if (!file) throw new Error('"file", "fileUrl", or "fileBase64" is needed to upload an asset');
      const form = new FormData();
      form.append("file", file);
      appendIfPresent(form, "public_id", text(config.publicId));
      appendIfPresent(form, "folder", text(config.folder));
      appendIfPresent(form, "tags", text(config.tags));
      appendIfPresent(form, "type", text(deliveryType));
      if (config.overwrite) form.append("overwrite", "true");
      return {
        method: "POST",
        path: `/${resourceType}/upload`,
        form,
        action: "upload the asset",
      };
    }
    case "asset.destroy": {
      const publicId = text(config.publicId);
      if (!publicId) throw new Error('"publicId" is needed to destroy an asset');
      const form = new FormData();
      form.append("public_id", publicId);
      appendIfPresent(form, "resource_type", text(resourceType));
      appendIfPresent(form, "type", text(deliveryType));
      form.append("invalidate", config.invalidate ? "true" : "false");
      return {
        method: "POST",
        path: `/${resourceType}/destroy`,
        form,
        action: "destroy the asset",
      };
    }
    case "asset.get": {
      const publicId = text(config.publicId);
      if (!publicId) throw new Error('"publicId" is needed to get an asset');
      return {
        method: "GET",
        path: `/resources/${resourceType}/${deliveryType}/${encodePublicId(publicId)}`,
        action: "get the asset",
      };
    }
    case "asset.list":
      return {
        method: "GET",
        path: `/resources/${resourceType}/${deliveryType}`,
        query: {
          prefix: text(config.prefix),
          max_results: config.maxResults,
          next_cursor: text(config.nextCursor),
        },
        action: "list assets",
      };
  }

  throw new Error(`Unknown Cloudinary operation "${op}"`);
}
