// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, toBinary } from "@zerodot/node-sdk";
import {
  callElevenLabs,
  callElevenLabsAudio,
  ELEVENLABS_CREDENTIAL,
  elevenLabsAccess,
} from "./api";
import { elevenLabsConfig } from "./config";
import { ELEVENLABS_ICON } from "./icon";
import { buildRequest } from "./request";

const MAX_VOICE_PAGES = 100;

function extensionFor(outputFormat: string, contentType: string): string {
  const fmt = outputFormat.trim().toLowerCase();
  if (fmt.startsWith("mp3_")) return "mp3";
  if (fmt.startsWith("pcm_")) return "pcm";
  if (fmt.startsWith("ulaw_")) return "ulaw";
  if (fmt.startsWith("alaw_")) return "alaw";
  if (fmt.startsWith("opus_")) return "opus";
  if (fmt.startsWith("aac_")) return "aac";
  if (fmt.startsWith("flac_")) return "flac";
  if (fmt.startsWith("wav_")) return "wav";
  const type = contentType.toLowerCase();
  if (type.includes("mpeg")) return "mp3";
  if (type.includes("wav")) return "wav";
  if (type.includes("ogg") || type.includes("opus")) return "ogg";
  if (type.includes("flac")) return "flac";
  if (type.includes("aac")) return "aac";
  if (type.includes("pcm")) return "pcm";
  return "bin";
}

function headerOf(headers: Headers, names: string[]): string | undefined {
  for (const name of names) {
    const value = headers.get(name);
    if (value && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function numberHeaderOf(headers: Headers, names: string[]): number | undefined {
  const value = headerOf(headers, names);
  if (value === undefined) return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

export default defineNode({
  type: "elevenlabs.api.node",
  label: "ElevenLabs",
  description:
    "Generate speech audio, list voices, get voice details, and list models in ElevenLabs",
  category: "integration",
  app: "ElevenLabs",
  actions: [
    { label: "Generate speech", config: { resource: "textToSpeech", operation: "generate" } },
    { label: "List voices", config: { resource: "voice", operation: "list" } },
    { label: "Get a voice", config: { resource: "voice", operation: "get" } },
    { label: "List models", config: { resource: "model", operation: "list" } },
  ],
  icon: "VolumeHighIcon",
  iconUrl: ELEVENLABS_ICON,
  config: elevenLabsConfig,
  defaultConfig: {
    resource: "textToSpeech",
    operation: "generate",
    outputFormat: "mp3_44100_128",
    outputProperty: "data",
    returnAll: false,
    limit: 100,
    timeoutMs: 30_000,
  },
  credentialTypes: [ELEVENLABS_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "textToSpeech")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = elevenLabsAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);
    const op = `${config.resource}.${config.operation}`;

    if (op === "textToSpeech.generate") {
      const audio = await callElevenLabsAudio(access, request, options);
      const ext = extensionFor(config.outputFormat, audio.contentType);
      const fileName = `speech.${ext}`;
      const property = config.outputProperty.trim() || "data";
      const requestId = headerOf(audio.headers, ["request-id", "x-request-id"]);
      const historyItemId = headerOf(audio.headers, ["history-item-id", "x-history-item-id"]);
      const characterCost = numberHeaderOf(audio.headers, [
        "character-cost",
        "x-character-cost",
        "x-character-count",
      ]);
      return {
        port: "out",
        data: {
          binary: {
            [property]: toBinary(audio.bytes, fileName, audio.contentType),
          },
          ...(requestId !== undefined ? { requestId } : {}),
          ...(historyItemId !== undefined ? { historyItemId } : {}),
          ...(characterCost !== undefined ? { characterCost } : {}),
          outputFormat: config.outputFormat,
          contentType: audio.contentType,
          size: audio.bytes.byteLength,
        },
      };
    }

    if (op === "voice.list") {
      const collected: unknown[] = [];
      let nextPageToken = config.nextPageToken?.trim() || undefined;
      let last: Record<string, unknown> | null = null;
      for (let page = 0; page < MAX_VOICE_PAGES; page++) {
        const pageRequest = buildRequest({
          ...config,
          nextPageToken,
        } as typeof config);
        const answer = await callElevenLabs(access, pageRequest, options);
        last = answer;
        const voices = Array.isArray(answer?.voices) ? answer.voices : [];
        collected.push(...voices);
        const next =
          typeof answer?.next_page_token === "string" && answer.next_page_token.trim() !== ""
            ? answer.next_page_token.trim()
            : undefined;
        const hasMore = answer?.has_more === true && next !== undefined;
        nextPageToken = next;
        if (!config.returnAll && collected.length >= config.limit) {
          return {
            port: "out",
            data: {
              ...(last ?? {}),
              voices: collected.slice(0, config.limit),
              has_more: hasMore || collected.length > config.limit,
              ...(nextPageToken !== undefined ? { next_page_token: nextPageToken } : {}),
            },
          };
        }
        if (!hasMore) break;
        if (config.returnAll && next === undefined) break;
      }
      return {
        port: "out",
        data: {
          ...(last ?? {}),
          voices: config.returnAll ? collected : collected.slice(0, config.limit),
          has_more: config.returnAll ? false : last?.has_more === true,
          ...(config.returnAll || nextPageToken === undefined
            ? {}
            : { next_page_token: nextPageToken }),
        },
      };
    }

    const answer = await callElevenLabs(access, request, options);
    if (op === "model.list" && answer && Array.isArray(answer.value)) {
      return { port: "out", data: answer.value };
    }
    return { port: "out", data: answer ?? { success: true } };
  },
});
