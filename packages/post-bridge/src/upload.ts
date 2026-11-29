// SPDX-License-Identifier: AGPL-3.0-only
import { readBinary } from "@zerodot/node-sdk";
import {
  type CallOptions,
  callPostBridge,
  type PostBridgeAccess,
  putMedia,
  uploadTargetOf,
} from "./api";
import { uploadUrlBody } from "./request";

export type UploadedMedia = {
  media_id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
};

/**
 * The upload flow of Post Bridge. Step 1 asks for a media ID and a signed URL. Step 2 sends the
 * bytes to that URL with PUT.
 */
export async function uploadBinary(
  access: PostBridgeAccess,
  input: unknown,
  property: string,
  overrides: { fileName?: string; mimeType?: string },
  options: CallOptions,
): Promise<UploadedMedia> {
  const file = readBinary(input, property);
  const bytes = Buffer.from(file.data, "base64");
  const name = overrides.fileName?.trim() || file.fileName;
  if (!name) {
    throw new Error(
      `A file name is needed to upload "${property}". Set "fileName", or set it in the binary data`,
    );
  }
  const mimeType = overrides.mimeType || file.mimeType;
  const body = uploadUrlBody(name, mimeType, bytes.byteLength);
  const answer = await callPostBridge(
    access,
    { method: "POST", path: "/v1/media/create-upload-url", body },
    options,
  );
  const target = uploadTargetOf(answer);
  await putMedia(target.uploadUrl, bytes, mimeType, options);
  return {
    media_id: target.mediaId,
    name: target.name || name,
    mime_type: mimeType,
    size_bytes: bytes.byteLength,
  };
}
