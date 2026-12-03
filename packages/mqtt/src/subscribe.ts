// SPDX-License-Identifier: AGPL-3.0-only
import { randomUUID } from "node:crypto";
import { defineNode } from "@zerodot/node-sdk";
import { z } from "zod";
import { MQTT_ICON } from "./icon";
import { connectMqtt, MQTT_CREDENTIAL_TYPES, type MqttQos } from "./mqtt";

const qosSchema = z
  .union([z.literal(0), z.literal(1), z.literal(2)])
  .default(0)
  .meta({
    title: "QoS",
    description: "Quality of service level for the subscription",
    labels: {
      0: "0 - At most once",
      1: "1 - At least once",
      2: "2 - Exactly once",
    },
    hints: {
      0: "Receive at most once",
      1: "Receive at least once",
      2: "Receive exactly once",
    },
  });

const config = z.object({
  topic: z.string().min(1).meta({
    title: "Topic",
    placeholder: "e.g. sensors/+/temperature",
    description: "The MQTT topic or topic filter to subscribe to",
  }),
  qos: qosSchema,
  jsonParseBody: z.boolean().default(false).meta({
    title: "JSON Parse Body",
    description: "Whether to read the message as JSON when it is valid JSON",
  }),
});

/** Text that is JSON gives the value. Other text stays text. */
export function parseMessage(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

/** The trigger input for one message. */
export function toMessageItem(
  topic: string,
  message: string,
  options: { jsonParseBody: boolean },
): { topic: string; message: unknown } {
  return {
    topic,
    message: options.jsonParseBody ? parseMessage(message) : message,
  };
}

export default defineNode({
  type: "trigger.mqtt",
  label: "On MQTT message",
  description: "Start a run when a message arrives on an MQTT topic",
  category: "trigger",
  app: "MQTT",
  icon: "Message01Icon",
  iconUrl: MQTT_ICON,
  config,
  defaultConfig: { topic: "", qos: 0, jsonParseBody: false },
  credentialTypes: MQTT_CREDENTIAL_TYPES,
  ports: { in: [], out: ["out"] },
  subtitle: (cfg) => (typeof cfg.topic === "string" && cfg.topic !== "" ? cfg.topic : undefined),
  run: ({ input }) => ({ port: "out", data: input }),
  async listen({ config: cfg, credential, signal, emit, fail }) {
    const client = await connectMqtt(credential);
    const abort = () => {
      void client.end().catch(() => {});
    };
    signal.addEventListener("abort", abort, { once: true });
    client.on("error", (error) => fail(error));
    try {
      // Messages go to runs in the order they came.
      let chain: Promise<void> = Promise.resolve();
      client.on("message", (topic, payload) => {
        const message = payload.toString();
        chain = chain
          .then(() =>
            emit({
              key: randomUUID(),
              data: toMessageItem(topic, message, cfg),
            }),
          )
          .catch((error) => fail(error instanceof Error ? error : new Error(String(error))));
      });
      await client.subscribe(cfg.topic, { qos: cfg.qos as MqttQos });
      return {
        async close() {
          signal.removeEventListener("abort", abort);
          try {
            await chain;
          } finally {
            await client.end();
          }
        },
      };
    } catch (error) {
      signal.removeEventListener("abort", abort);
      await client.end().catch(() => {});
      throw error;
    }
  },
});
