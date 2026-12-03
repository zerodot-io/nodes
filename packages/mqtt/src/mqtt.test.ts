// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { z } from "zod";
import { mqttCredential } from "./credential";
import { nodes } from "./index";
import { _setMqttConnector, type MqttConnection, mqttConnectOptions } from "./mqtt";
import { forItem, publishMessage } from "./publish";
import { parseMessage, toMessageItem } from "./subscribe";

type MessageHandler = (topic: string, payload: Buffer) => void;
type ErrorHandler = (error: Error) => void;

/** A fake MQTT connection that records calls and emits events. */
function fakeConnection() {
  const calls: Array<[string, ...unknown[]]> = [];
  let messageHandler: MessageHandler | undefined;
  let errorHandler: ErrorHandler | undefined;
  let ended = 0;
  const client: MqttConnection = {
    async publish(topic, message, options) {
      calls.push(["publish", topic, message, options]);
    },
    async subscribe(topic, options) {
      calls.push(["subscribe", topic, options]);
    },
    on(event, handler) {
      if (event === "message") messageHandler = handler as MessageHandler;
      else errorHandler = handler as ErrorHandler;
    },
    async end() {
      ended += 1;
      calls.push(["end"]);
    },
  };
  return {
    client,
    calls,
    get ended() {
      return ended;
    },
    emitMessage(topic: string, payload: string | Buffer) {
      messageHandler?.(topic, typeof payload === "string" ? Buffer.from(payload) : payload);
    },
    emitError(error: Error) {
      errorHandler?.(error);
    },
  };
}

const registry = new Map(nodes.map((node) => [node.type, node]));

const basePublish = {
  topic: "t",
  message: "m",
  qos: 0 as const,
  retain: false,
};

const publishConfig = (override: Record<string, unknown>) => {
  const node = registry.get("mqtt.publish");
  assert.ok(node);
  return node.config.parse({ ...basePublish, ...override }) as Parameters<typeof publishMessage>[1];
};

afterEach(() => {
  _setMqttConnector(undefined);
});

describe("mqttConnectOptions", () => {
  it("reads the broker URL and optional auth fields", () => {
    assert.deepEqual(
      mqttConnectOptions({
        type: "mqtt.connection",
        data: {
          brokerUrl: "mqtt://localhost:1883",
          username: "u",
          password: "p",
          clientId: "c",
        },
      }),
      {
        brokerUrl: "mqtt://localhost:1883",
        username: "u",
        password: "p",
        clientId: "c",
      },
    );
  });

  it("omits empty optional fields", () => {
    assert.deepEqual(
      mqttConnectOptions({ type: "mqtt.connection", data: { brokerUrl: "ws://b" } }),
      {
        brokerUrl: "ws://b",
      },
    );
  });

  it("fails without a credential or broker URL", () => {
    assert.throws(() => mqttConnectOptions(null), /Pick an MQTT broker credential/);
    assert.throws(
      () => mqttConnectOptions({ type: "mqtt.connection", data: {} }),
      /no "brokerUrl"/,
    );
  });
});

describe("publish helpers", () => {
  it("resolves templated topic and message per item", () => {
    const resolved = forItem(
      publishConfig({ topic: "sensors/{{ $json.id }}", message: "{{ $json.value }}" }),
      {
        $json: { id: "a", value: 1 },
      },
    );
    assert.equal(resolved.topic, "sensors/a");
    assert.equal(resolved.message, "1");
  });

  it("publishes and returns the output item", async () => {
    const fake = fakeConnection();
    const out = await publishMessage(
      fake.client,
      publishConfig({ topic: "events", message: "hello", qos: 1, retain: true }),
      { id: 1 },
    );
    assert.deepEqual(out, { id: 1, topic: "events", qos: 1, retain: true });
    assert.deepEqual(fake.calls, [["publish", "events", "hello", { qos: 1, retain: true }]]);
  });

  it("asks for a missing topic", async () => {
    const fake = fakeConnection();
    await assert.rejects(
      publishMessage(fake.client, publishConfig({ topic: "" }), {}),
      /Set the topic/,
    );
  });
});

describe("subscribe helpers", () => {
  it("parses JSON messages when enabled", () => {
    assert.deepEqual(toMessageItem("t", '{"a":1}', { jsonParseBody: true }), {
      topic: "t",
      message: { a: 1 },
    });
    assert.deepEqual(toMessageItem("t", "{bad", { jsonParseBody: true }), {
      topic: "t",
      message: "{bad",
    });
    assert.deepEqual(toMessageItem("t", '{"a":1}', { jsonParseBody: false }), {
      topic: "t",
      message: '{"a":1}',
    });
  });

  it("parseMessage leaves plain text alone", () => {
    assert.equal(parseMessage("plain"), "plain");
    assert.deepEqual(parseMessage("[1,2]"), [1, 2]);
  });
});

describe("mqtt credential and nodes", () => {
  it("checks the credential data", () => {
    const ok = mqttCredential.fields.safeParse({
      brokerUrl: "mqtt://localhost:1883",
      username: "u",
      password: "p",
      clientId: "id",
    });
    assert.equal(ok.success, true);
    assert.equal(mqttCredential.fields.safeParse({}).success, false);
  });

  it("tests the connection by connecting and closing", async () => {
    const fake = fakeConnection();
    _setMqttConnector(async () => fake.client);
    await mqttCredential.test?.({
      type: "mqtt.connection",
      data: { brokerUrl: "mqtt://localhost:1883" },
    } as never);
    assert.equal(fake.ended, 1);
  });

  it("carry the icon with the package", () => {
    assert.match(mqttCredential.iconUrl ?? "", /^data:image\/svg\+xml;base64,/);
    assert.match(registry.get("mqtt.publish")?.iconUrl ?? "", /^data:image\/svg\+xml;base64,/);
    assert.match(registry.get("trigger.mqtt")?.iconUrl ?? "", /^data:image\/svg\+xml;base64,/);
  });

  it("are in the registry", () => {
    const publish = registry.get("mqtt.publish");
    assert.equal(publish?.credentialTypes?.[0], "mqtt.connection");
    assert.equal(publish?.config.safeParse({ topic: "t", qos: 3 }).success, false);
    const trigger = registry.get("trigger.mqtt");
    assert.equal(trigger?.category, "trigger");
    assert.equal(typeof trigger?.listen, "function");
  });

  it("publishes through the node run", async () => {
    const fake = fakeConnection();
    _setMqttConnector(async () => fake.client);
    const node = registry.get("mqtt.publish");
    assert.ok(node);
    const result = await node.run({
      config: node.config.parse({
        topic: "events/{{ $json.id }}",
        message: "hi",
        qos: 1,
        retain: false,
      }),
      input: [{ id: 7 }],
      credential: { type: "mqtt.connection", data: { brokerUrl: "mqtt://localhost:1883" } },
      signal: new AbortController().signal,
      scope: {},
      tables: null,
      sandbox: null,
    } as never);
    assert.deepEqual(result, {
      port: "out",
      data: [{ id: 7, topic: "events/7", qos: 1, retain: false }],
    });
    assert.deepEqual(fake.calls, [
      ["publish", "events/7", "hi", { qos: 1, retain: false }],
      ["end"],
    ]);
  });

  it("listens for MQTT messages", async () => {
    const fake = fakeConnection();
    _setMqttConnector(async () => fake.client);
    const node = registry.get("trigger.mqtt");
    assert.ok(node);
    const emitted: Array<{ key: string; data: unknown }> = [];
    const controller = new AbortController();
    const handle = await node.listen?.({
      config: node.config.parse({ topic: "sensors/#", qos: 1, jsonParseBody: true }),
      credential: { type: "mqtt.connection", data: { brokerUrl: "mqtt://localhost:1883" } },
      signal: controller.signal,
      emit: async (event: { key: string; data: unknown }) => {
        emitted.push(event);
      },
      fail: (error: Error) => {
        throw error;
      },
    } as never);
    assert.deepEqual(fake.calls[0], ["subscribe", "sensors/#", { qos: 1 }]);
    fake.emitMessage("sensors/a", '{"temp":21}');
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(emitted.length, 1);
    assert.deepEqual(emitted[0]?.data, { topic: "sensors/a", message: { temp: 21 } });
    assert.equal(typeof emitted[0]?.key, "string");
    await handle?.close({ remove: false });
    assert.equal(fake.ended, 1);
  });
});

describe("labels and hints", () => {
  for (const type of ["mqtt.publish", "trigger.mqtt"]) {
    it(`${type} has labels and hints for every enum`, () => {
      const node = registry.get(type);
      assert.ok(node);
      const schema = z.toJSONSchema(node.config, { io: "input", unrepresentable: "any" }) as {
        properties: Record<
          string,
          { enum?: unknown[]; labels?: Record<string, string>; hints?: Record<string, string> }
        >;
      };
      for (const [name, property] of Object.entries(schema.properties)) {
        if (!property.enum) continue;
        for (const value of property.enum) {
          const key = String(value);
          assert.ok(
            property.labels?.[key] ?? property.labels?.[value as unknown as string],
            `${name}.${String(value)} has no label`,
          );
          assert.ok(
            property.hints &&
              (key in property.hints || (value as unknown as string) in property.hints),
            `${name}.${String(value)} has no hint`,
          );
        }
      }
    });
  }
});
