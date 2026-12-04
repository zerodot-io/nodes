# @zerodot/gupshup

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/gupshup/gupshup.svg" alt="Gupshup logo" width="48" height="48">

Send WhatsApp messages and manage templates in Gupshup.

## Install

In zerodot, go to **System > Nodes** and install **Gupshup**.

Manual: install `@zerodot/gupshup` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Gupshup (`gupshup.whatsapp`)

- **Message**: send a session message (text or raw message JSON), send a template message
- **Template**: list templates for an app

Session and template messages are sent as form-encoded requests to the Gupshup WhatsApp API. The `message` and `template` fields are sent as JSON strings. Source, destination, and app name can come from the node config or fall back to the credential.

## Credential

**Gupshup API** (`gupshup.api`): `apiKey` (secret), optional `appName`, optional `sourcePhone`, and optional `appId`. The API key is sent as the `apikey` header. The **Test** button validates the credential shape, and if an App ID is present it checks template access.

## License

AGPL-3.0-only
