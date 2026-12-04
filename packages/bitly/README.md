# @zerodot/bitly

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/bitly/bitly.svg" alt="Bitly logo" width="48" height="48">

Create, get, and update Bitly short links. List the bitlinks of a group, and read the click counts of a bitlink. Connect with a Bitly access token.

## Install

In zerodot, go to **System > Nodes** and install **Bitly**.

Manual: install `@zerodot/bitly` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Bitly (`bitly.api`)

- **Bitlink**: create, get, update, get many, get clicks summary

**Bitlink ID.** Get, update, and clicks summary need **Bitlink**, in `domain/hash` format, for example `bit.ly/abc123`. The node rejects a value with no `/`. A scheme such as `https://` is removed, so `https://bit.ly/abc123` is sent as `bit.ly/abc123`.

**Create.** Needs **Long URL**, the destination URL. These fields are optional:

- **Domain**: the short domain. If it is empty, the node does not send it, and Bitly uses its default, `bit.ly`. A custom domain must be attached to your Bitly account.
- **Group GUID**: the group for the new bitlink. Optional. If it is empty, the node does not send it.
- **Title**: the title of the bitlink.
- **Tags**: a list of tags. An empty tag list is not sent.

The output is the bitlink that Bitly returns.

**Update.** Needs **Bitlink**. It sends only the fields you set:

- **Long URL**: a new destination URL.
- **Title**.
- **Tags**: when this field is set, the node sends it. An empty list is sent too.
- **Archived**: true or false.

**Get many.** Needs **Group GUID**. These settings change the result:

- **Archived Filter**: **Active only** (default), **Archived only**, or **Both**. The node always sends this filter.
- **Size**: the number of bitlinks, from 1 to 100.
- **Search After**: the pagination token from a previous answer.
- **Query**: text to search for in the bitlinks. For example, `docs`.

The output is the answer of Bitly as it is. The node does not read the next page for you. Copy the pagination token into **Search After** to read the next page.

**Get clicks summary.** Needs **Bitlink**. These settings change the result:

- **Unit**: `minute`, `hour`, `day` (default), `week`, or `month`.
- **Units**: the number of units to read. The default is `-1`, which means all units.
- **Unit Reference**: an ISO 8601 timestamp, for the most recent time to read. It is optional.

The output is the answer of Bitly as it is.

When Bitly answers with no body, the node returns `{ "success": true }`. This happens, for example, on an update.

**Destructive operations.** The node has no delete operation. **Update** can archive a bitlink with **Archived**.

**Binary data.** The node does not read or write binary data.

**Limits and retries.** Each call has a timeout. The default is 30 seconds. The node does not retry a failed call. It does not follow redirects. Error messages include the Bitly message. Hints are added for these statuses:

- `401`: the access token was not accepted.
- `403`: the access token may lack access to the resource.
- `404`: check the IDs.
- `429`: the rate limit was reached. Try again later.

## Credentials

### Bitly access token (`bitly.accessToken`)

- **Access Token** (`accessToken`): the access token. This value is secret.

The node sends the token as a Bearer token. The node does not set scopes.

The test of the credential calls `GET /v4/user`.

Setup:

1. In Bitly, open **Settings > Developer settings > API**.
2. Copy an access token. Create one if you have none.
3. In zerodot, create a **Bitly access token** credential.
4. Paste the token into **Access Token**. Save and test the credential.

## License

AGPL-3.0-only
