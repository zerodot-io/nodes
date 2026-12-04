# @zerodot/ntfy

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/ntfy/ntfy.svg" alt="ntfy logo" width="48" height="48">

Publish notifications to ntfy topics and read the cached messages of a topic. Works with the public server at `ntfy.sh` and with a self-hosted ntfy server. Connect with a server URL and, for protected topics, an access token.

## Install

In zerodot, go to **System > Nodes** and install **ntfy**.

Manual: install `@zerodot/ntfy` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### ntfy (`ntfy.api`)

- **Message**: publish, get

**Publish.** Sends a notification to a topic. Set **Topic** and **Message**. These are required.

- **Title** is optional.
- **Priority** goes from 1 (min) to 5 (max). The default is 3. The node always sends a priority.
- **Tags** takes comma-separated tags or emoji shortcodes, for example `warning, skull`. The node sends them as a list.

The output is the JSON that ntfy returns for the message, such as its `id`, `time`, and `topic`.

**Get.** Reads the cached messages of a topic. Set **Topic**. The node asks ntfy for the messages once, and does not wait for new ones.

- **Since** sets the start. It takes `all` (the default), a timestamp, a duration such as `10m`, or the ID of a message. The field description lists these forms.
- **Limit** sets the maximum number of messages, from 1 to 10000. The default is 100.

The output depends on how many messages there are:

- No messages: `{ "success": true }`.
- One message: the message object.
- Two or more messages: `{ "messages": [ ... ] }`, a list of the message objects.

The shape of the output changes with the number of messages. Check for `messages` when you read the output.

**Behavior notes**

- **Required fields.** Both operations need **Topic**. Publish also needs **Message**. The node checks them before it calls ntfy, and the error names the field.
- **Topic names.** The topic is put in the URL path, and a `/` in it is encoded. The topic `a/b` is sent as `a%2Fb`.
- **Server URL.** Trailing slashes are removed from the server URL. A path in the server URL is kept, so `https://host.example.com/ntfy` sends Get to `https://host.example.com/ntfy/<topic>/json`. Publish sends a JSON request to the server URL.
- **Search and filter.** Get has no search or filter. Use **Since** and **Limit** to narrow the messages.
- **Pagination.** The node does not page. **Limit** is the only cap.
- **Binary data.** The node does not read or write binary data. Attachments are not supported.
- **Destructive operations.** The node has no delete operation. A publish sends a notification to everyone who subscribes to the topic.
- **Timeouts.** Each call stops after **timeoutMs** (30000 by default, up to 300000).
- **Retries.** The node does not retry a failed call.
- **Errors.** An error gives the method and the path, the HTTP status, and ntfy's message when ntfy sends one. For `401`, `403`, `404`, and `429`, the message adds a short hint.

## Credentials

### ntfy server (`ntfy.credential`)

- **Server URL** (`serverUrl`): the ntfy server URL. The default is `https://ntfy.sh`, the public server. The field is required.
- **Access Token** (`accessToken`): optional and secret. Use it for protected topics or servers. When it is set, each request sends it as a bearer token. When it is empty, no `Authorization` header is sent.

The credential test calls `GET /v1/health` on the server.

Setup:

1. Set **Server URL** to `https://ntfy.sh`, or to the address of your own ntfy server.
2. If the topic or the server needs authentication, set **Access Token** to a token that can use the topic.
3. Test the credential. The test checks the health of the server. It does not check access to a topic.

## License

AGPL-3.0-only
