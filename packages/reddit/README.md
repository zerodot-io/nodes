# @zerodot/reddit

Reddit node package for zerodot.

## Credential

Create a **Reddit access token** credential with an OAuth 2.0 bearer token from the [Reddit API](https://www.reddit.com/dev/api/).

- The token is sent as a Bearer token to `https://oauth.reddit.com`.
- Reddit requires a descriptive User-Agent; this package sends `zerodot:nodes:1.0.0 (by /u/zerodot)`.
- Creating posts and getting the current user require a user-context token with the appropriate scopes (for example `submit` and `identity`).

## Operations

- **Post**: Create, Get
- **Search**: List
- **Subreddit**: Get
- **User**: Get Current User

## Notes

- Reddit OAuth base URL: `https://oauth.reddit.com`
- Post creation uses `POST /api/submit` with form-encoded data.
- Post lookup uses `GET /api/info?id=t3_{postId}`.
- Search uses `GET /search` and returns Reddit listing data.
