// SPDX-License-Identifier: AGPL-3.0-only
import type { ResolvedCredential } from "@zerodot/node-sdk";

export const MQTT_CREDENTIAL_TYPES = ["mqtt.connection"];

export type MqttQos = 0 | 1 | 2;

export interface MqttConnection {
  publish(
    topic: string,
    message: string,
    options: { qos: MqttQos; retain: boolean },
  ): Promise<void>;
  subscribe(topic: string, options: { qos: MqttQos }): Promise<void>;
  on(event: "message", handler: (topic: string, payload: Buffer) => void): void;
  on(event: "error", handler: (error: Error) => void): void;
  end(): Promise<void>;
}

export type MqttConnector = (credential: ResolvedCredential) => Promise<MqttConnection>;

let testConnector: MqttConnector | undefined;

/** Test hook. Replaces the real MQTT connection. */
export function _setMqttConnector(fn: MqttConnector | undefined): void {
  testConnector = fn;
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/** Connection options from an `mqtt.connection` credential. */
export function mqttConnectOptions(credential: ResolvedCredential | null): {
  brokerUrl: string;
  username?: string;
  password?: string;
  clientId?: string;
} {
  if (credential?.type !== "mqtt.connection") throw new Error("Pick an MQTT broker credential");
  const brokerUrl = text(credential.data.brokerUrl);
  if (!brokerUrl) throw new Error('The credential has no "brokerUrl"');
  const options: { brokerUrl: string; username?: string; password?: string; clientId?: string } = {
    brokerUrl,
  };
  const username = text(credential.data.username);
  const password = text(credential.data.password);
  const clientId = text(credential.data.clientId);
  if (username) options.username = username;
  if (password) options.password = password;
  if (clientId) options.clientId = clientId;
  return options;
}

const CONNECT_TIMEOUT_MS = 10_000;

/** Connects to the broker. The real mqtt client loads on first use. */
export async function connectMqtt(credential: ResolvedCredential | null): Promise<MqttConnection> {
  if (testConnector) {
    if (credential?.type !== "mqtt.connection") throw new Error("Pick an MQTT broker credential");
    const brokerUrl = text(credential.data.brokerUrl);
    if (!brokerUrl) throw new Error('The credential has no "brokerUrl"');
    return await testConnector(credential);
  }
  const options = mqttConnectOptions(credential);
  const mqtt = await import("mqtt");
  const client = await mqtt.connectAsync(options.brokerUrl, {
    username: options.username,
    password: options.password,
    clientId: options.clientId,
    connectTimeout: CONNECT_TIMEOUT_MS,
    // A node run is short. Do not reconnect in the background.
    reconnectPeriod: 0,
  });
  return {
    async publish(topic, message, publishOptions) {
      await client.publishAsync(topic, message, publishOptions);
    },
    async subscribe(topic, subscribeOptions) {
      await client.subscribeAsync(topic, subscribeOptions);
    },
    on(event, handler) {
      if (event === "message") {
        client.on("message", handler as (topic: string, payload: Buffer) => void);
      } else {
        client.on("error", handler as (error: Error) => void);
      }
    },
    async end() {
      await client.endAsync();
    },
  };
}
