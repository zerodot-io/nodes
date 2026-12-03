# @zerodot/spotify

Spotify node package for zerodot.

## Credential

Create a **Spotify access token** credential with an OAuth 2.0 access token from the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) or OAuth flow.

- The token must have the scopes required by the operations you use.
- Getting the current user (`/me`) requires a user-context token with `user-read-private` and/or `user-read-email` scopes.

## Operations

- **Search**: Search Tracks, Artists, Albums, or Playlists
- **Track**: Get
- **Artist**: Get
- **Album**: Get
- **Playlist**: Get
- **User**: Get Current User

## Notes

- Spotify Web API base URL: `https://api.spotify.com/v1`
- Search supports types `track`, `artist`, `album`, and `playlist`.
