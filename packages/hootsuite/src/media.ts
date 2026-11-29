// SPDX-License-Identifier: AGPL-3.0-only
import { readBinary } from "@zerodot/node-sdk";
import { callHootsuite, type HootsuiteAccess } from "./api";

type Options = { signal: AbortSignal; timeoutMs: number };

export type UploadSettings = {
  /** The name of the binary property in the input. */
  property: string;
  /** Empty means the type of the binary data. */
  mimeType?: string;
  waitUntilReady: boolean;
  pollIntervalMs: number;
  readyTimeoutSeconds: number;
};

type MediaInfo = { id?: string; uploadUrl?: string; state?: string };

const asInfo = (answer: Record<string, unknown> | null): MediaInfo => {
  const data = answer?.data;
  return typeof data === "object" && data !== null && !Array.isArray(data) ? data : {};
};

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

/**
 * The upload flow of Hootsuite: ask for an upload URL, `PUT` the bytes to it, and check the
 * status until the media is `READY`. Returns the media ID and the last known state.
 */
export async function uploadMedia(
  access: HootsuiteAccess,
  input: unknown,
  settings: UploadSettings,
  options: Options,
): Promise<{ id: string; state: string | undefined }> {
  const binary = readBinary(input, settings.property);
  const mimeType = settings.mimeType?.trim() || binary.mimeType || "application/octet-stream";
  const bytes = new Uint8Array(Buffer.from(binary.data, "base64"));
  if (bytes.byteLength === 0) throw new Error("The binary data is empty");

  const created = asInfo(
    await callHootsuite(
      access,
      { method: "POST", path: "/v1/media", body: { sizeBytes: bytes.byteLength, mimeType } },
      options,
    ),
  );
  if (!created.id || !created.uploadUrl) throw new Error("Hootsuite sent no upload URL");

  // The upload URL is a signed S3 URL. It must not get the Hootsuite token.
  const put = await fetch(created.uploadUrl, {
    method: "PUT",
    headers: { "content-type": mimeType },
    body: bytes,
    redirect: "error",
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]),
  });
  if (!put.ok) throw new Error(`The upload of the media failed (${put.status})`);

  let state: string | undefined = created.state;
  if (!settings.waitUntilReady) return { id: created.id, state };

  const deadline = Date.now() + settings.readyTimeoutSeconds * 1000;
  for (;;) {
    const status = asInfo(
      await callHootsuite(
        access,
        { method: "GET", path: `/v1/media/${encodeURIComponent(created.id)}` },
        options,
      ),
    );
    state = status.state;
    if (state === "READY") return { id: created.id, state };
    // The API documents only QUEUED and READY. Any other state cannot become READY.
    if (state !== undefined && state !== "QUEUED") {
      throw new Error(`The media processing stopped with state "${state}"`);
    }
    if (Date.now() >= deadline) {
      throw new Error(`The media is not ready after ${settings.readyTimeoutSeconds} seconds`);
    }
    await sleep(settings.pollIntervalMs, options.signal);
  }
}
