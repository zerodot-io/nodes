# @zerodot/gotify

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/gotify/gotify.svg" alt="Gotify logo" width="48" height="48">

Send messages, read and delete messages, and list applications on a Gotify server. Create a message with an application token. Get all messages, delete a message, and get all applications with a client token. Connect with the server URL and the tokens of the server.

## Install

In zerodot, go to **System > Nodes** and install **Gotify**.

Manual: install `@zerodot/gotify` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Gotify (`gotify.api`)

- **Message**: create, get all, delete
- **Application**: get all

**Create.** **Message** is required. **Title** is optional. **Priority** is a number from 0 to 10, and it is 5 by default. The node always sends the priority. **Extras** is an optional object of extra data that goes with the message. The node uses the application token for this operation.

**Get all messages.** **Limit** (1 to 200) and **Since** are optional. Only the values that you set are sent. **Since** returns messages with an ID lower than the value that you give. The node makes one call and does not follow pages.

**Delete.** **Message ID** is required, and it must be a whole number of at least 1. The message is deleted for good. The node does not ask for confirmation.

**Get all applications.** Lists the applications on the server. The node makes one call.

**Output.** The node returns the JSON object that the server sends. If the server sends a JSON array, the output is `{ "value": [...] }`. If the server sends no body, the output is `{ "success": true }`.

**Tokens.** Create a message uses the application token. Get all messages, delete, and get all applications use the client token. A run without the client token fails with a message that says a client token is needed.

**Server URL.** Trailing slashes are removed. The path of each call is added to the server URL, so a server under a sub-path also works.

**Binary data.** Not used.

**Errors.** A Gotify error stops the run and shows the request, the status code, and the message from Gotify. For 401, 403, 404, and 429, the error adds a hint. The tokens are never in the error text. Redirects are errors.

**Limits.** Each request waits up to `timeoutMs` (30000 milliseconds by default, up to 300000). The node does not retry a request.

## Credentials

- **Gotify server** (`gotify.credential`): the server URL and the tokens.
  - **Server URL** (`serverUrl`): the base URL of your Gotify server, for example `https://gotify.example.com`. This value is not secret.
  - **App Token** (`appToken`): the token of a Gotify application. It is used to create messages. It is required, also when you run only operations that use the client token. This value is secret.
  - **Client Token** (`clientToken`): the token of a Gotify client. It is optional, but get all messages, delete, and get all applications need it. This value is secret.

The credential test calls `GET /version` without a token, with a timeout of 10 seconds. It checks that the server answers. It does not check the tokens.

1. In Gotify, create an application. Copy its token. This is the **App Token**.
2. In Gotify, create a client. Copy its token. This is the **Client Token**.
3. In zerodot, create a **Gotify server** credential.
4. Enter the server URL, the app token, and the client token.
5. Save the credential and run the test.

## License

AGPL-3.0-only
