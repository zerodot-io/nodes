// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode, resolveTemplate } from "@zerodot/node-sdk";
import { z } from "zod";
import { MQTT_ICON } from "./icon";
import { connectMqtt, MQTT_CREDENTIAL_TYPES, type MqttQos } from "./mqtt";
import { type Row, toItems } from "./util";

const qosSchema = z
  .union([z.literal(0), z.literal(1), z.literal(2)])
  .default(0)
  .meta({
    title: "QoS",
    description: "Quality of service level for the published message",
    labels: {
      0: "0 - At most once",
      1: "1 - At least once",
      2: "2 - Exactly once",
    },
    hints: {
      0: "Send once, no delivery confirmation",
      1: "Confirm delivery, may deliver more than once",
      2: "Confirm delivery exactly once",
    },
  });

const config = z.object({
  topic: z.string().default("").meta({
    title: "Topic",
    description: "The MQTT topic to publish to",
  }),
  message: z.string().default("").meta({
    title: "Message",
    description: "The message payload to publish",
  }),
  qos: qosSchema,
  retain: z.boolean().default(false).meta({
    title: "Retain",
    description: "Whether the broker should retain this message for new subscribers",
  }),
});

type Config = z.output<typeof config>;

const RAW_KEYS = ["topic", "message"] as const;

const asText = (value: unknown): string => {
  if (typeof value === "string") return value;
  return JSON.stringify(value) ?? "";
};

/** Resolves the templated keys for one item. */
export function forItem(cfg: Config, scope: Record<string, unknown>): Config {
  const resolved: Config = { ...cfg };
  for (const name of RAW_KEYS) {
    const value = resolveTemplate(cfg[name], scope);
    resolved[name] = typeof value === "string" ? value : asText(value);
  }
  return resolved;
}

const need = (value: string, what: string): string => {
  if (value === "") throw new Error(`Set the ${what}`);
  return value;
};

/** Publishes one message and returns the output item. */
export async function publishMessage(
  client: {
    publish(
      topic: string,
      message: string,
      options: { qos: MqttQos; retain: boolean },
    ): Promise<void>;
  },
  cfg: Config,
  item: Row,
): Promise<Row> {
  const topic = need(cfg.topic, "topic");
  await client.publish(topic, cfg.message, { qos: cfg.qos, retain: cfg.retain });
  return { ...item, topic, qos: cfg.qos, retain: cfg.retain };
}

export default defineNode({
  type: "mqtt.publish",
  label: "MQTT Publish",
  description: "Publish a message to an MQTT topic",
  category: "integration",
  app: "MQTT",
  icon: "Message01Icon",
  iconUrl: MQTT_ICON,
  config,
  defaultConfig: { topic: "", message: "", qos: 0, retain: false },
  rawConfigKeys: [...RAW_KEYS],
  credentialTypes: MQTT_CREDENTIAL_TYPES,
  ports: { in: ["in"], out: ["out"] },
  subtitle: (cfg) => (typeof cfg.topic === "string" && cfg.topic !== "" ? cfg.topic : undefined),
  async run({ config: cfg, input, credential, scope, signal }) {
    const items = toItems(input);
    if (items.length === 0) return { port: "out", data: [] };
    const client = await connectMqtt(credential);
    const abort = () => {
      void client.end().catch(() => {});
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
      const out: Row[] = [];
      for (const [index, item] of items.entries()) {
        const itemScope = { ...scope, $item: item, $json: item, $index: index };
        out.push(await publishMessage(client, forItem(cfg, itemScope), item));
      }
      return { port: "out", data: out };
    } finally {
      signal.removeEventListener("abort", abort);
      await client.end();
    }
  },
});
