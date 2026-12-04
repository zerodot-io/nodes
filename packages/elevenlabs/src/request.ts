// SPDX-License-Identifier: AGPL-3.0-only
import type { ElevenLabsRequest } from "./api";
import type { ElevenLabsConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`ElevenLabs ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The ElevenLabs API request for one operation, without the network. */
export function buildRequest(config: ElevenLabsConfig): ElevenLabsRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "textToSpeech.generate": {
      const body: Record<string, unknown> = {
        text: need(config.text, "text", op),
      };
      const modelId = optionalString(config.modelId);
      const languageCode = optionalString(config.languageCode);
      if (modelId !== undefined) body.model_id = modelId;
      if (config.voiceSettings !== undefined) body.voice_settings = config.voiceSettings;
      if (languageCode !== undefined) body.language_code = languageCode;
      if (config.seed !== undefined) body.seed = config.seed;
      return {
        method: "POST",
        path: `/v1/text-to-speech/${id(config.voiceId, "voiceId", op)}`,
        query: { output_format: config.outputFormat },
        body,
      };
    }
    case "voice.get":
      return {
        method: "GET",
        path: `/v1/voices/${id(config.voiceId, "voiceId", op)}`,
      };
    case "voice.list": {
      const query: Record<string, string | number | boolean | undefined> = {};
      const search = optionalString(config.search);
      const nextPageToken = optionalString(config.nextPageToken);
      if (config.pageSize !== undefined) query.page_size = config.pageSize;
      if (nextPageToken !== undefined) query.next_page_token = nextPageToken;
      if (search !== undefined) query.search = search;
      return {
        method: "GET",
        path: "/v2/voices",
        query,
      };
    }
    case "model.list":
      return {
        method: "GET",
        path: "/v1/models",
      };
  }

  throw new Error(`Unknown ElevenLabs operation "${op}"`);
}
