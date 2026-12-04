# @zerodot/medium

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/medium/medium.svg" alt="Medium logo" width="48" height="48">

Get the profile of the authenticated Medium user, list the publications of a user, get the contributors of a publication, and create posts. Connect with a Medium integration token.

## Install

In zerodot, go to **System > Nodes** and install **Medium**.

Manual: install `@zerodot/medium` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Medium (`medium.api`)

- **User**: get me
- **Publication**: list, get contributors
- **Post**: create

**Get Me.** Gets the details of the user of the integration token. It takes no fields.

**List.** Lists the publications of a user. Set **User ID**. This field is required.

**Get Contributors.** Gets the contributors of a publication. Set **Publication ID**. This field is required.

**Create.** Creates a post. These fields are required:

- **Title** (`title`). Medium uses it for SEO and listings. Add it to **Content** too if you want it shown in the post.
- **Content** (`content`). The body of the post in the format of **Content Format**.
- **User ID** or **Publication ID**.

**Where the post goes.** If **Publication ID** is set, the node creates the post under the publication, and **User ID** is not used. If it is empty, the node creates the post under the user with **User ID**.

**Post fields.**

- **Content Format** (`contentFormat`): `markdown` (the default) or `html`.
- **Tags** (`tags`): a comma-separated list. Empty items are left out. Medium uses only the first three tags, so the node sends only the first three.
- **Canonical URL** (`canonicalUrl`): the original URL of content that was published elsewhere. Sent only when set.
- **Publish Status** (`publishStatus`): `public` (the default), `draft`, or `unlisted`.
- **License** (`license`): `all-rights-reserved` (the default), `cc-40-by`, `cc-40-by-sa`, `cc-40-by-nd`, `cc-40-by-nc`, `cc-40-by-nc-nd`, `cc-40-by-nc-sa`, `cc-40-zero`, or `public-domain`.
- **Notify Followers** (`notifyFollowers`): `false` by default.

**Output.** Each operation returns one item on the `out` port with the JSON answer of Medium. An answer with no body returns `{ "success": true }`.

**Timeout.** `timeoutMs` sets the time limit of one call. The default is 30000. The allowed range is 1 to 300000.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** The node has no delete or update operation. **Create** publishes the post as public unless you change **Publish Status**. The node does not ask for confirmation.

**Errors.** When Medium returns an error status, the run fails. The message has the status and the first error message from Medium. For 400, 401, 403, 404, and 429 the message adds a hint. A redirect is an error. The token never appears in an error message.

**Pagination.** The node makes one request for each run. It does not page through results.

**Limits.** The node makes no retries. When Medium returns a 429 status, the run fails with a rate limit message.

## Credentials

### Medium integration token (`medium.accessToken`)

- **Integration Token** (`accessToken`): the integration token from your Medium account settings. It is secret.

The node calls `/v1/me` on `https://api.medium.com` to test the credential, with a timeout of 10 seconds. The node sends the token as a Bearer token.

Setup:

1. Get an integration token from your Medium account settings.
2. In zerodot, create a **Medium integration token** credential.
3. Paste the token into **Integration Token**.
4. Run the credential test.

## License

AGPL-3.0-only
