# @zerodot/linkedin

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/linkedin/linkedin.svg" alt="LinkedIn logo" width="48" height="48">

Create and delete text posts on LinkedIn, and read the profile of the authenticated member. Connect with a LinkedIn OAuth 2.0 access token.

## Install

In zerodot, go to **System > Nodes** and install **LinkedIn**.

Manual: install `@zerodot/linkedin` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### LinkedIn (`linkedin.api`)

- **Post**: create, delete
- **User**: get current user

**Create.** Set **Author** and **Text**. Both are required.

- **Author** is the author URN of the member, for example `urn:li:person:...`.
- **Text** is the post text. It is sent as the body of a text post.

The post is published at once. It is public. The node sends no media, so the post has text only.

**Delete.** Set **Post URN** to the full URN of the post, for example `urn:li:share:...` or `urn:li:ugcPost:...`. The node sends a DELETE request for this post. The URN is encoded in the request path.

**Get Current User.** Reads the authenticated member profile from `/v2/userinfo`. It takes no fields.

**Output.** Each operation returns one item on the `out` port.

- Create returns the JSON answer of LinkedIn. When the answer has no body, it returns `{ "success": true }`. The node does not read response headers.
- Delete returns `{ "success": true }` when LinkedIn sends no body.
- Get Current User returns the JSON answer of `/v2/userinfo`, for example `sub` and `name`.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** **Delete** removes the post. **Create** publishes a public post at once. The node does not ask for confirmation.

**API.** The node calls `https://api.linkedin.com`. It creates and deletes posts with `/v2/ugcPosts`. It sends the headers `x-restli-protocol-version: 2.0.0` and `linkedin-version: 202601`.

**Timeout.** `timeoutMs` sets the time limit of one call. The default is 30000. The allowed range is 1 to 300000.

**Errors.** When LinkedIn returns an error status, the run fails. The message has the status and the message from LinkedIn. For 401, 403, and 429 the message adds a hint. A redirect is an error. The access token never appears in an error message.

**Limits.** The node makes one call for each run. It does not retry. It does not page through results. LinkedIn sets the rate limits.

## Credentials

### LinkedIn access token (`linkedin.accessToken`)

- **Access Token** (`accessToken`): the OAuth 2.0 access token. It is secret.

The token needs scopes for posting and for reading the member profile, such as `w_member_social`, `openid`, and `profile`. The node calls `/v2/userinfo` to test the credential, with a timeout of 10 seconds.

Setup:

1. Open the [LinkedIn Developer Portal](https://www.linkedin.com/developers/) and create an app.
2. Get an OAuth 2.0 access token for the member with the scopes listed above.
3. In zerodot, create a **LinkedIn access token** credential and paste the token into **Access Token**.
4. Run the credential test.

## License

AGPL-3.0-only
