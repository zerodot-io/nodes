// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["textToSpeech", "voice", "model"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  textToSpeech: ["generate"],
  voice: ["list", "get"],
  model: ["list"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

/** Show a field for these operations of these resources. */
const on = (resources: Resource | Resource[], ...operations: string[]) => ({
  showWhen: {
    resource: Array.isArray(resources) ? resources : [resources],
    operation: operations,
  },
});

export const elevenLabsConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("textToSpeech")
      .meta({
        labels: {
          textToSpeech: "Text to Speech",
          voice: "Voice",
          model: "Model",
        },
        hints: {
          textToSpeech: "Generate speech audio from text",
          voice: "List and inspect voices",
          model: "List available models",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("generate")
      .meta({
        labels: {
          generate: "Generate",
          list: "List",
          get: "Get",
        },
        hints: {
          generate: "Generate speech audio",
          list: "List items",
          get: "Get one item by ID",
        },
      }),
    voiceId: z
      .string()
      .optional()
      .meta({
        ...on(["textToSpeech", "voice"], "generate", "get"),
        title: "Voice ID",
        description: "The ElevenLabs voice ID",
        requiredWhenShown: true,
      }),
    text: z
      .string()
      .optional()
      .meta({
        ...on("textToSpeech", "generate"),
        ui: "textarea",
        title: "Text",
        description: "The text to convert to speech",
        requiredWhenShown: true,
      }),
    modelId: z
      .string()
      .optional()
      .meta({
        ...on("textToSpeech", "generate"),
        title: "Model ID",
        description: "The ElevenLabs model ID to use for speech generation",
      }),
    outputFormat: z
      .string()
      .default("mp3_44100_128")
      .meta({
        ...on("textToSpeech", "generate"),
        title: "Output Format",
        description: "Audio output format, for example mp3_44100_128, pcm_16000, or ulaw_8000",
      }),
    outputProperty: z
      .string()
      .min(1)
      .default("data")
      .meta({
        ...on("textToSpeech", "generate"),
        title: "Output Binary Field",
        description: "The generated audio goes to binary.<property> of the output",
      }),
    voiceSettings: z
      .record(z.string(), z.unknown())
      .optional()
      .meta({
        ...on("textToSpeech", "generate"),
        title: "Voice Settings",
        description:
          "Optional voice settings object, such as stability, similarity_boost, style, or use_speaker_boost",
      }),
    languageCode: z
      .string()
      .optional()
      .meta({
        ...on("textToSpeech", "generate"),
        title: "Language Code",
        description: "Optional ISO 639-1 language code to enforce",
      }),
    seed: z
      .number()
      .int()
      .min(0)
      .max(4_294_967_295)
      .optional()
      .meta({
        ...on("textToSpeech", "generate"),
        title: "Seed",
        description: "Optional seed for deterministic generation",
      }),
    search: z
      .string()
      .optional()
      .meta({
        ...on("voice", "list"),
        title: "Search",
        description: "Optional search text to filter voices",
      }),
    pageSize: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .meta({
        ...on("voice", "list"),
        title: "Page Size",
        description: "Number of voices to request per page",
      }),
    nextPageToken: z
      .string()
      .optional()
      .meta({
        ...on("voice", "list"),
        title: "Next Page Token",
        description: "Pagination token from a previous voice list response",
      }),
    returnAll: z
      .boolean()
      .default(false)
      .meta({
        ...on("voice", "list"),
        title: "Return All",
        description: "Fetch all pages of voices",
      }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(1_000)
      .default(100)
      .meta({
        ...on("voice", "list"),
        title: "Limit",
        description: "Maximum number of voices to return when Return All is off",
        showWhen: { resource: ["voice"], operation: ["list"], returnAll: [false] },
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

export type ElevenLabsConfig = z.output<typeof elevenLabsConfig>;
