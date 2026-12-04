# @zerodot/intercom

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/intercom/intercom.svg" alt="Intercom logo" width="48" height="48">

Create, get, update, list, and search contacts. Create, get, list, search, and reply to conversations. Create and list notes on a contact. The node calls the Intercom REST API with an access token.

## Install

In zerodot, go to **System > Nodes** and install **Intercom**.

Manual: install `@zerodot/intercom` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Intercom (`intercom.api`)

- **Contact**: create, get, update, list, search
- **Conversation**: create, get, list, search, reply
- **Note**: create, list

**Contact.**

- **Create** sends a `POST` to `/contacts`. Set any of **Email**, **External ID**, **Phone**, **Name**, **Role**, and **Custom Attributes (JSON)**.
- **Get** reads `/contacts/<ID>`.
- **Update** sends a `PUT` to `/contacts/<ID>`. It sends only the fields that you set.
- **List** reads `/contacts`. Set **Per Page** and **Starting After**.
- **Search** sends a `POST` to `/contacts/search`. Set **Query (JSON)**.

**Conversation.**

- **Create** sends a `POST` to `/conversations`. Set **From Type**, **From ID**, and **Body**.
- **Get** reads `/conversations/<ID>`.
- **List** reads `/conversations`. Set **Per Page** and **Starting After**.
- **Search** sends a `POST` to `/conversations/search`. Set **Query (JSON)**.
- **Reply** sends a `POST` to `/conversations/<ID>/reply`. Set **Message Type**, **Body**, and either **Admin ID** or **Intercom User ID**. The reply is sent as an admin when **Admin ID** is set. Otherwise it is sent as a user.

**Note.**

- **Create** sends a `POST` to `/contacts/<Contact ID>/notes`. Set **Body**. **Admin ID** is optional.
- **List** reads `/contacts/<Contact ID>/notes`. Set **Per Page** and **Starting After**.

**Required fields and formats.**

- **Contact Get** and **Contact Update** need **ID**.
- **Conversation Get** and **Conversation Reply** need **ID**.
- **Conversation Create** needs **Body**, **From Type**, and **From ID**.
- **Conversation Reply** needs **Body**, **Message Type**, and **Admin ID** or **Intercom User ID**.
- **Note Create** and **Note List** need **Contact ID**. **Note Create** also needs **Body**.
- **Contact Search** and **Conversation Search** need **Query (JSON)**.
- **Role** is `user` or `lead`. **From Type** is `user`, `lead`, or `contact`. **Message Type** is `comment`, `note`, or `quick_reply`.
- **Custom Attributes (JSON)**, **Query (JSON)**, and **Payload (JSON)** must be JSON objects.
- **Per Page** is a whole number from 1 to 150.
- The node encodes IDs in the URL path. A value with a `/` stays one path segment.

**Search syntax.** **Query (JSON)** is a JSON object with the Intercom search query. For example:

```json
{ "field": "email", "operator": "=", "value": "a@b.com" }
```

For a conversation search, use a field such as `open`:

```json
{ "field": "open", "operator": "=", "value": true }
```

**Payload.** **Payload (JSON)** is an optional JSON object for create, update, reply, and search. The node merges it into the request body after the other fields. A key in Payload replaces the same key that the node sets. Use it for fields that this node does not have.

**Pagination.** Lists and searches return one page. Set **Per Page** and **Starting After** to read the next page. The value for **Starting After** is the cursor from the response, `pages.next.starting_after`. The node does not follow the cursor by itself.

**Output shape.** The node returns the JSON object from Intercom as it is. A JSON list is wrapped as `{ "value": [...] }`. When Intercom sends an empty answer, the node returns `{ "success": true }`. When a successful answer is not JSON, the run fails.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** **Update** changes the fields that you set on a contact. **Reply** and **Create** (conversation) send messages. The node does not ask for confirmation. Note that the node has no delete operation.

**Timeout.** Every request has a timeout. **Timeout** (`timeoutMs`) is 30,000 ms by default. It can be set from 1 to 300,000 ms. A request that takes longer fails.

**Retries and redirects.** The node does not retry a failed request. It does not follow redirects. A redirect is an error.

**API limits.** Intercom can answer with 429 when it limits requests. The node reports this with a hint, and does not retry. The node sends the `Intercom-Version` header `2.14`.

**Errors.** An error includes the status code, the messages from Intercom, and the field name when Intercom gives one. For 401, 403, 404, and 429 the node adds a short hint. Error messages never include the access token.

## Credentials

- **Intercom API** (`intercom.api`):
  - **Access Token** (`accessToken`): the access token of your Intercom app. The token is secret.
  - **Region** (`region`): `us`, `eu`, or `au`. The default is `us`. Choose the region of your workspace. The base URL is `https://api.intercom.io`, `https://api.eu.intercom.io`, or `https://api.au.intercom.io`.

The credential test calls `GET /me` with the token, with a timeout of 10 seconds.

Setup steps:

1. Sign in to Intercom and open the developer settings.
2. Get an access token.
3. Copy the token. Keep it secret.
4. Find the region of your workspace. Use `us`, `eu`, or `au`.
5. In zerodot, create an **Intercom API** credential. Enter the **Access Token** and choose the **Region**.
6. Save the credential and run the test.

## License

AGPL-3.0-only
