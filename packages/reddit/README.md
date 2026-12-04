# @zerodot/reddit

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/reddit/reddit.svg" alt="Reddit logo" width="48" height="48">

Create and read posts, search posts, read subreddits, and read the current user on Reddit. Connect with an OAuth 2.0 bearer token from the Reddit API.

## Install

In zerodot, go to **System > Nodes** and install **Reddit**.

Manual: install `@zerodot/reddit` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Reddit (`reddit.api`)

- **Post**: create, get
- **Search**: list
- **Subreddit**: get
- **User**: get current user (`getMe`)

**Create a post.** Set **Subreddit** (the name without `r/`) and **Title**. **Kind** is **Text** (the default) or **Link**. For a text post, **Text** is optional. For a link post, **URL** is required and **Text** is not sent.

**Get a post.** Set **Post ID**, without the `t3_` prefix. The prefix is added when it is missing.

**Search posts.** Set **Query**. **Limit** is the number of results, from 1 to 100 (25 by default). **Sort** is `relevance`, `hot`, `top`, `new`, or `comments`. **Time** is `hour`, `day`, `week`, `month`, `year`, or `all` (`all` by default). The search only returns links (`type=link`). Search syntax follows the Reddit search. The node does not add any syntax of its own.

**Get a subreddit.** Set **Subreddit**, without `r/`. The node reads `/r/<name>/about`. A name with a `/` is encoded, so it cannot change the path.

**Get current user.** Reads `/api/v1/me` for the token owner. It needs no field.

**API calls.** Create sends a form-encoded `POST /api/submit`. Get a post reads `GET /api/info?id=t3_<id>`. Search reads `GET /search`.

**Required fields.** Each operation checks its fields before the request. A missing field fails the run with a message such as `Reddit post.create needs "title"`.

**Output.** The node sends the JSON answer of Reddit on the `out` port as `data`. An empty answer gives `{ "success": true }`. If the answer is a JSON array, the node wraps it as `{ "value": [...] }`. Post, search, and subreddit answers are Reddit listings and objects, as the API returns them. Reddit can answer a create request with status 200 and a `json.errors` list. If that list is not empty, the node fails with the error text.

**Pagination.** The node does not page. Search returns up to the Limit you set, once per run.

**Binary data.** The node does not read or write binary data.

**Limits and retries.** A request stops after the Timeout, 30 seconds by default and at most 300 seconds. The node does not retry. A 429 error says the Reddit rate limit was reached. The request goes to `https://oauth.reddit.com`.

**User-Agent.** Every request sends the User-Agent `zerodot:nodes:1.0.0 (by /u/zerodot)`.

## Credentials

- **Reddit access token** (`reddit.accessToken`):
  - **Access Token** (`accessToken`): an OAuth 2.0 bearer token for the Reddit API. Secret.

The node sends the token as `Authorization: Bearer <token>`. The credential test calls `/api/v1/me`. A 401 error means Reddit did not accept the token. A 403 error means the token may lack the scope or permission the operation needs. The node does not set or check scopes. Creating a post and getting the current user need a user token with the matching scopes, for example `submit` and `identity`.

Setup steps:

1. Create an app in your Reddit account, following the Reddit API documentation at https://www.reddit.com/dev/api/.
2. Get an OAuth 2.0 access token for the app with the permissions your operations need.
3. In zerodot, create a **Reddit access token** credential. Paste the token into **Access Token**.
4. Test the credential.

## License

AGPL-3.0-only
