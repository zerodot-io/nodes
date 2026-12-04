# @zerodot/spotify

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/spotify/spotify.svg" alt="Spotify logo" width="48" height="48">

Search tracks, artists, albums, and playlists on Spotify. Get a track, artist, album, or playlist by ID, and get the current user. Connect with a Spotify OAuth 2.0 access token.

## Install

In zerodot, go to **System > Nodes** and install **Spotify**.

Manual: install `@zerodot/spotify` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Spotify (`spotify.api`)

The node calls the Spotify Web API at `https://api.spotify.com/v1`.

- **Search**: list
- **Track**: get
- **Artist**: get
- **Album**: get
- **Playlist**: get
- **User**: get current user (`getMe`)

**Search.** Set **Query** to the search text. Spotify search keywords and field filters work in the query. For example, `daft punk` searches for those words. **Type** sets the kind of item: track (the default), artist, album, or playlist. **Limit** sets the number of results per request, from 1 to 50 (default 20). **Offset** sets the index of the first result (default 0).

**Get.** Set the Spotify ID of the item: **Track ID**, **Artist ID**, **Album ID**, or **Playlist ID**. The node puts the ID in the path, and encodes it.

**User.** Get Current User returns the profile of the user that the token belongs to. It needs no input.

**Required fields.** Search needs **Query**. Each get operation needs its ID.

**Output.** The node gives the JSON answer of Spotify as it is. For a search, the answer is an object with one key for each type, for example `tracks`, and the items are in its `items` list. If Spotify sends no body, the output is `{ "success": true }`. If Spotify sends a JSON array or another value that is not an object, the output is `{ "value": ... }`.

**Pagination.** The node makes one request per run. To read more results, change **Offset** and run the node again. The node has no option to read all pages.

**Errors and limits.** When Spotify returns an error, the node fails with the status code and the message of Spotify. For 401, 403, and 429 errors, the message adds a short hint. The access token is never part of an error message. The node does not follow redirects. The **Timeout** (`timeoutMs`) of a request is 30000 ms by default, and up to 300000 ms.

**Destructive operations.** The node has no operation that changes data. All operations are reads.

**Binary data.** The node does not read or write binary data.

## Credentials

- **Spotify access token** (`spotify.accessToken`):
  - **Access Token** (`accessToken`): a Spotify OAuth 2.0 access token. This field is secret.

The node does not refresh the token. When Spotify rejects the token (401), paste a new token into the credential.

The token needs the scopes for the operations that you use. **Get Current User** needs a user token with the `user-read-private` and/or `user-read-email` scopes. The test of the credential calls the current user endpoint (`/me`). A token that the endpoint rejects fails the test.

Setup steps:

1. Get an OAuth 2.0 access token from the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) or from your OAuth flow.
2. In zerodot, create a **Spotify access token** credential.
3. Paste the token into **Access Token**.
4. Save the credential. zerodot calls the current user endpoint to test it.

## License

AGPL-3.0-only
