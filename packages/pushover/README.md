# @zerodot/pushover

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/pushover/pushover.svg" alt="Pushover logo" width="48" height="48">

Send push notifications and check emergency receipts with Pushover. Validate a user or group key and its devices. Connect with a Pushover application API token and a user or group key.

## Install

In zerodot, go to **System > Nodes** and install **Pushover**.

Manual: install `@zerodot/pushover` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Pushover (`pushover.api`)

- **Message**: send
- **User**: validate
- **Receipt**: get, cancel

**API.** The node calls `https://api.pushover.net/1`. POST requests have a form-encoded body. The token and the user key are sent as the `token` and `user` parameters, not in a header. The node does not retry, and it does not send attachments.

**Send a message.** Set **Message**. It is required. Set **Title**, **Device**, **Sound**, **URL**, and **URL Title** if you need them. **Device** takes one device name or several names separated by commas. **User Key** overrides the user key of the credential. **Timestamp** is a Unix time in seconds. **TTL** is the time to live in seconds. Empty values are left out of the request.

**Priority.** The levels are -2 (lowest), -1 (low), 0 (normal, the default), 1 (high), and 2 (emergency).

**Emergency priority (2).** Set **Retry** and **Expire**. **Retry** is at least 30 seconds. **Expire** is at most 10800 seconds. The node stops the run before the call if one of them is missing. Pushover then returns a receipt ID in its answer. Use **Callback** for an acknowledgement URL and **Tags** for tags on the receipt.

**Formatting.** **HTML** and **Monospace** cannot be on together. The node stops the run before the call if both are on.

**Validate a user.** Checks the user key, and the device if you set **Device**. The request uses the user key of the credential, or **User Key** if you set it.

**Get a receipt.** Set **Receipt** to the receipt ID. The node returns the status of the emergency message.

**Cancel a receipt.** Set **Receipt** to the receipt ID. Pushover then stops the retries for this emergency message.

**Output.** The node returns the JSON answer of Pushover on the `out` port. For a message the answer has `status` and `request`. For a receipt or a user check, the answer has the fields that Pushover returns for it.

**Errors.** A failed call stops the run with the status and the error list of Pushover. The message also has the request ID, if Pushover sends one. For a 429 or 5xx status the message shows the wait time from Pushover, if there is one. Secrets are never part of an error message.

**Timeout.** The `timeoutMs` field sets the time limit of one call in milliseconds. The default is 30000. The maximum is 300000.

## Credentials

- **Pushover API** (`pushover.api`): two fields. Both are secret.
  - **API Token** (`apiToken`, secret): your Pushover application API token.
  - **User Key** (`userKey`, secret): your Pushover user or group key.

zerodot tests the credential with a user validation call.

Setup:

1. Create an application in the Pushover dashboard. Copy its API token.
2. Copy your user key or group key from the Pushover dashboard.
3. In zerodot, create a **Pushover API** credential. Paste the API token into **API Token** and the key into **User Key**.

## License

AGPL-3.0-only
