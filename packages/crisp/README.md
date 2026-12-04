# @zerodot/crisp

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/crisp/crisp.svg" alt="Crisp logo" width="48" height="48">

Manage conversations, messages, and people profiles in Crisp. The node calls the Crisp REST API for one website. It can list, create, read, and change the state of conversations. It can send and read messages, and it can read, create, update, and list people profiles.

## Install

In zerodot, go to **System > Nodes** and install **Crisp**.

Manual: install `@zerodot/crisp` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Crisp (`crisp.api`)

- **Conversation**: list, create, get, change state
- **Message**: send, get messages
- **People**: get profile, create profile, update profile, list profiles

**Website ID.** Every operation needs a website ID. Set **Website ID** in the node, or leave it empty to use the website ID of the credential. When both are set, the value in the node config wins.

**Conversation list.** Returns one page of conversations. **Page Number** starts at 1. Change it to read the next page.

**Conversation create.** Creates a conversation. It sends no body.

**Conversation get.** Needs **Session ID**.

**Change state.** Needs **Session ID** and **State**. State is `pending`, `unresolved`, or `resolved`.

**Send message.** Needs **Session ID** and **Content**. These fields have defaults:

- **Message Type**: `text` (default), `note`, `file`, `animation`, `audio`, `picker`, `field`, `event`, `frame`, or `identity`.
- **From**: `operator` (default) or `user`.
- **Origin**: `chat` (default), `email`, or `urn`.

The node sends the values as they are. It does not check the content for each type.

**Get messages.** Needs **Session ID**. It returns the messages of the conversation.

**People profile get and update.** Both need **People ID**.

**People profile create.** Needs **Email** and **Nickname**. Crisp requires both. The nickname is sent as `person.nickname`. If one is empty, the node stops with an error and sends no request.

**People profile update.** Needs **People ID**. Set **Email**, **Nickname**, or both. The node sends each value that is set. If both are empty, the node stops with an error and sends no request.

**People profile list.** Returns one page of profiles. **Page Number** starts at 1.

**IDs.** Session IDs and People IDs go into the URL path, and the node encodes them, so a `/` in a value does not add a path segment.

**Output.** The output is the `data` of the Crisp answer. If the answer has no `data`, the output is the whole answer. If there is no data, the output is `{ "success": true }`. The node does not return binary data.

## Behavior notes

- **Required fields.** Each operation checks its required fields before it calls Crisp. A missing field fails the run.
- **Binary data.** The node has no binary input or output. Message content is text.
- **Errors.** Crisp answers with an error envelope. The node fails when the HTTP status is an error, and also when the answer has `error: true`. An error names the action, the HTTP status, and Crisp's reason. It adds a short hint for statuses 401, 403, 404, 409, and 422. The key never appears in an error.
- **Retries.** The node does not retry.
- **Redirects.** The node does not follow redirects.
- **Timeout.** Each run has a timeout of 30 seconds by default. The maximum is 300 seconds.

## Credentials

### Crisp API (`crisp.api`)

- **Tier** (`tier`): `Plugin` (default) or `Website`. The node sends it in the `X-Crisp-Tier` header. Not secret.
- **Identifier** (`identifier`): The Crisp token identifier. Not secret.
- **Key** (`key`): The Crisp token key. Secret.
- **Website ID** (`websiteId`): The Crisp website ID. Optional. When it is set, the credential test checks this website.

The credential has no scope setting. The node sends the identifier and key as HTTP Basic authentication to `https://api.crisp.chat/v1`.

The credential test calls `GET /website/{websiteId}` when a website ID is set. Otherwise it calls `GET /user/account`.

Setup:

1. Get a token identifier and a token key for your Crisp account.
2. Find the website ID of the website you want to use.
3. In zerodot, create a **Crisp API** credential.
4. Enter the tier, the identifier, the key, and the website ID. Save the credential.

## License

AGPL-3.0-only
