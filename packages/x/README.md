# @zerodot/x

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/x/x.svg" alt="X logo" width="48" height="48">

Create, get, and delete posts on X (formerly Twitter). Get a user by username or the current user, and search recent posts. Connect with a bearer token from the X Developer Portal.

## Install

In zerodot, go to **System > Nodes** and install **X**.

Manual: install `@zerodot/x` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### X (`x.api`)

The node calls the X API v2 at `https://api.x.com/2`.

- **Post**: create, get, delete
- **User**: get by username, get current user
- **Search**: search recent posts

**Create.** Set **Text**. The node sends the text as the post. X allows up to 280 characters for most accounts. The node does not check the length.

**Get and delete.** Set **Post ID**. The node sends the ID in the path. **Delete** removes the post. The node makes one request.

**Get by username.** Set **Username** without the `@`. The node asks X for these user fields: `created_at`, `description`, `public_metrics`, `profile_image_url`, `username`, and `name`.

**Get current user.** Has no fields. It asks X for the same user fields as **Get by username**. It needs a user-context token.

**Get post.** The node asks X for these post fields: `created_at`, `author_id`, `public_metrics`, and `text`.

**Search recent.** Set **Query**. X search operators work. For example, `from:XDevelopers` finds recent posts by that user. Search covers the last 7 days.

**Max Results** sets the number of posts per page, from 10 to 100. The default is 10. **Next Token** takes the pagination token from a previous search answer. The node makes one request per run. It does not follow the next page by itself.

**Output.** The output is the JSON answer of X, usually with a `data` field. For a search, the answer can also include `meta`. If X sends no body, the output is `{ "success": true }`.

**Errors.** When X returns an error status, the run fails with the status code and the message of X. For 401, 403, and 429, the message also has a hint. A redirect makes the request fail.

**Binary data.** The node does not read or write binary data.

**Limits.** The node makes one request per run and does not retry. An X rate limit (HTTP 429) fails the run with a message. The **Timeout** field sets the time limit for the request. It is 30 seconds by default and can be up to 300 seconds.

## Credentials

### X bearer token (`x.bearerToken`)

- **Bearer Token** (`bearerToken`, secret): the bearer token from the X Developer Portal. It can be an app-only token or a user-context OAuth 2.0 token.

The node does not list token scopes. The field description says that app-only tokens work for public read endpoints. Creating or deleting posts and getting the current user need a user-context token.

Setup:

1. Sign in to the [X Developer Portal](https://developer.x.com/). Create an app, or open an existing one.
2. Copy a bearer token. Use a user-context OAuth 2.0 token if you need to create or delete posts or get the current user.
3. In zerodot, create an **X bearer token** credential. Paste the token into **Bearer Token**.
4. Save the credential. The credential test looks up the public user `X` by username.

## License

AGPL-3.0-only
