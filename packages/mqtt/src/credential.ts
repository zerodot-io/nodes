// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { MQTT_ICON } from "./icon";
import { connectMqtt } from "./mqtt";

export const mqttCredential: CredentialTypeDefinition = {
  type: "mqtt.connection",
  label: "MQTT broker",
  fields: z.object({
    brokerUrl: z.string().min(1).meta({
      title: "Broker URL",
      description:
        "The broker URL, for example mqtt://localhost:1883 or ws://broker.example.com:9001",
    }),
    username: z.string().min(1).optional().meta({
      title: "Username",
      description: "Username for broker authentication",
    }),
    password: z.string().min(1).optional().meta({
      title: "Password",
      description: "Password for broker authentication",
    }),
    clientId: z.string().min(1).optional().meta({
      title: "Client ID",
      description: "Optional MQTT client ID. Leave empty to let the broker or client generate one",
    }),
  }),
  secretFields: ["password"],
  icon: "Message01Icon",
  iconUrl: MQTT_ICON,
  async test(credential) {
    const client = await connectMqtt(credential);
    try {
      // The connection is enough to confirm the broker is reachable.
      await Promise.resolve();
    } finally {
      await client.end();
    }
  },
};
