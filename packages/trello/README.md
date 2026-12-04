# @zerodot/trello

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/trello/trello.svg" alt="Trello logo" width="48" height="48">

Create, get, update, and delete cards in Trello. Get the lists of a board, and the boards of a member. The node calls the Trello REST API (`https://api.trello.com/1`) with an API key and an API token.

## Install

In zerodot, go to **System > Nodes** and install **Trello**.

Manual: install `@zerodot/trello` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Trello (`trello.api`)

- **Card**: Create, Get, Update, Delete
- **List**: Get All (the lists of a board)
- **Board**: Get All (the boards of a member)

### Behavior notes

- **Card Create.** **List ID** and **Name** are required. **Description** and **Due Date** are optional. **Due Date** is an ISO 8601 string, for example `2026-12-31T12:00:00.000Z`.
- **Card Get, Update, and Delete.** **Card ID** is required.
- **Card Update.** The node sends only the fields that you fill in. These fields are **Name**, **Description**, **List ID**, **Closed**, and **Due Date**. **List ID** moves the card to that list. **Closed** is sent as `closed`. On archives the card. Off, when set, sends `false`.
- **Card Delete.** Removes the card. The node sends a DELETE request for the card.
- **List Get All.** **Board ID** is required. **Filter** shows `open` lists by default. It can also be `closed` or `all`.
- **Board Get All.** **Member** is `me` by default. Enter a member ID or a username to read another member's boards.
- **Output.** The node returns the JSON answer of Trello. A list answer (Get All) is returned as `{ "value": [...] }`. When Trello sends no content, the output is `{ "success": true }`.
- **Errors.** When Trello returns an error status, the node fails. The message has the text from Trello and a hint. The API key and the token are never in the message.
- **Requests.** The API key and the API token are sent in the `Authorization` header of each request, as `OAuth oauth_consumer_key="...", oauth_token="..."`. They are not in the URL.
- **Pagination.** None. Each run makes one call.
- **Binary data.** None.
- **Timeout.** The **Timeout** setting is in milliseconds. It is 30000 by default and up to 300000.
- **Retries.** None.

## Credentials

### Trello API key and token (`trello.apiKeyToken`)

- **API Key** (`apiKey`): the API key from the Trello Power-Up admin. This value is secret.
- **API Token** (`apiToken`): the API token that grants access to your Trello account. This value is secret.

The token grants access to your Trello account. Keep it secret. The credential is tested with `GET /1/members/me`. The package does not set token scopes.

Setup:

1. Get the API key from the [Trello Power-Up admin](https://trello.com/power-ups/admin).
2. Get an API token for your Trello account.
3. In zerodot, create a **Trello API key and token** credential. Enter both values.

## License

AGPL-3.0-only
