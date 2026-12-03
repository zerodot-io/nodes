# @zerodot/youtube

YouTube node package for zerodot.

## Credential

Create a **YouTube access token** credential with an OAuth 2.0 access token for the [YouTube Data API v3](https://developers.google.com/youtube/v3).

- Read operations such as video lookup, channel lookup, search, and playlist lookup work with a token that has YouTube read access.
- The credential test checks authenticated channel access with `channels?part=id&mine=true`.

## Operations

- **Video**: Get
- **Channel**: Get
- **Playlist**: Get, List by Channel
- **Search**: List

## Notes

- YouTube Data API v3 base URL: `https://www.googleapis.com/youtube/v3`
- Search uses the `search.list` endpoint and supports type filtering and pagination.
- Playlist list uses `playlists.list` with a channel ID and supports pagination.
