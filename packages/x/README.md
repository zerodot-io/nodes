# @zerodot/x

X (formerly Twitter) node package for zerodot.

## Credential

Create an **X bearer token** credential with a bearer token from the [X Developer Portal](https://developer.x.com/).

- **App-only bearer tokens** work for public read endpoints such as post lookup, user lookup by username, and recent search.
- **User-context OAuth 2.0 bearer tokens** are required for creating posts, deleting posts, and getting the current authenticated user (`/2/users/me`).

## Operations

- **Post**: Create, Get, Delete
- **User**: Get by Username, Get Current User
- **Search**: Search Recent Posts (last 7 days)

## Notes

- X API v2 base URL: `https://api.x.com/2`
- Create/Delete/Get current user require a user-context bearer token.
- Search recent posts returns posts from the last 7 days and supports X search operators.
