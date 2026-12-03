# @zerodot/mqtt

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mqtt/mqtt.svg" alt="MQTT logo" width="48" height="48">

Publish messages to MQTT topics and subscribe to incoming messages. Use it to send MQTT messages and trigger workflows from topic subscriptions.

## Install

In zerodot, go to **System > Nodes** and install **MQTT**.

Manual: install `@zerodot/mqtt` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### MQTT Publish (`mqtt.publish`)

Publishes a message to an MQTT topic. Configure the topic, message payload, QoS level (0, 1, or 2), and whether the broker should retain the message.

### On MQTT message (`trigger.mqtt`)

Starts a run when a message arrives on an MQTT topic or topic filter. It can read the message body as JSON when the payload is valid JSON.

## Credential

**MQTT broker** (`mqtt.connection`): `brokerUrl`, `username`, `password`, `clientId`. The broker URL is required, for example `mqtt://localhost:1883` or `ws://broker.example.com:9001`. The password is secret.

## License

AGPL-3.0-only
