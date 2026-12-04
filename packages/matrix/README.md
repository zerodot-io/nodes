# @zerodot/matrix

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/matrix/matrix.svg" alt="Matrix logo" width="48" height="48">

Send messages and events to Matrix rooms, join and leave rooms, read room state, and list joined rooms. Connect with the homeserver URL and an access token of a Matrix user.

## Install

In zerodot, go to **System > Nodes** and install **Matrix**.

Manual: install `@zerodot/matrix` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Matrix (`matrix.api`)

- **Message**: send
- **Event**: send
- **Room**: get state, join, leave, list joined

**Send a message.** Set **Room ID** and **Text**. Both are required. **Message Type** (`msgtype`) sets the Matrix message type. It is `m.text` by default. Use `m.notice` for a notice. The node sends a `m.room.message` event with the fields `msgtype` and `body`. It does not send a formatted body.

**Send an event.** Set **Room ID**, **Event Type**, and **Content (JSON)**. All three are required. Content must be a JSON object, not an array or a plain value. The node sends the object as the content of the event as it is.

**Get state.** Set **Room ID**. Set **State Event Type** to read one kind of state event. Set **State Key** too, if the event has one. The state key is empty by default. Without a state event type, the node returns all state events of the room. **State Key** needs **State Event Type**. If **State Key** is set and **State Event Type** is empty, the node fails with an error and sends no request.

**Join.** Set **Room ID or Alias**, for example `!room:example.com` or `#room:example.com`.

**Leave.** Set **Room ID**. The node sends a leave request for the room.

**List Joined.** Takes no fields. It returns the rooms that the user has joined.

**Output.** Each operation returns one item on the `out` port.

- Send message and send event return the JSON answer of the homeserver. This includes `event_id`.
- Get state returns the JSON answer of the homeserver. Without a state event type, the answer is a list of state events, wrapped as `{ "value": [...] }`.
- Join, list joined, and other object answers return the JSON answer of the homeserver.
- An answer with no body returns `{ "success": true }`.

**Transaction IDs.** Each send uses a new transaction ID. The node does not retry a failed call.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** The node has no delete operation. **Leave** removes the user from the room. The send operations post to the room, and **Send an event** sends any event type that you give. The node does not ask for confirmation.

**Timeout.** `timeoutMs` sets the time limit of one call. The default is 30000. The allowed range is 1 to 300000.

**Errors.** When the homeserver returns an error status, the run fails. The message has the status and the `error` text from the homeserver. For 401, 403, 404, and 429 the message adds a hint. A redirect is an error. The access token never appears in an error message.

**Limits.** The node makes one call for each run. It does not page through results. The homeserver sets the rate limits.

## Credentials

### Matrix access token (`matrix.accessToken`)

- **Homeserver URL** (`homeserverUrl`): the base URL of the homeserver, for example `https://matrix.org`. A trailing slash is removed. It is not secret.
- **Access Token** (`accessToken`): the access token of a Matrix user. It is secret.

The node calls `/_matrix/client/v3/account/whoami` to test the credential, with a timeout of 10 seconds.

Setup:

1. Get an access token for the Matrix user from the homeserver.
2. In zerodot, create a **Matrix access token** credential.
3. Enter the base URL of the homeserver in **Homeserver URL**.
4. Paste the token into **Access Token**.
5. Run the credential test.

## License

AGPL-3.0-only
