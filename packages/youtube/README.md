# @zerodot/youtube

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/youtube/youtube.svg" alt="YouTube logo" width="48" height="48">

Get videos, channels, and playlists on YouTube, list the playlists of a channel, and search videos, channels, or playlists. Connect with an OAuth 2.0 access token for the YouTube Data API v3.

## Install

In zerodot, go to **System > Nodes** and install **YouTube**.

Manual: install `@zerodot/youtube` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### YouTube (`youtube.api`)

The node calls the YouTube Data API v3 at `https://www.googleapis.com/youtube/v3`.

- **Video**: get
- **Channel**: get
- **Playlist**: get, list by channel
- **Search**: list

**Video get.** Set **Video ID**. The node asks for the `snippet`, `statistics`, and `contentDetails` parts.

**Channel get.** Set **Channel ID**. The node asks for the `snippet`, `statistics`, and `contentDetails` parts.

**Playlist get.** Set **Playlist ID**. The node asks for the `snippet` and `contentDetails` parts.

**Playlist list by channel.** Set **Channel ID**. The node asks for up to **Max Results** playlists (1 to 50, default 10) and sends **Page Token** when it is set. The editor shows **Max Results** and **Page Token** for this operation too. With the defaults, the operation returns the first 10 playlists. The editor does not show **Channel ID** for playlist get, because that operation does not use it.

**Search.** Set **Query**. **Type** sets what to find: **Video** (the default), **Channel**, or **Playlist**. **Max Results** sets the number of results per page, from 1 to 50. The default is 10. **Page Token** takes the token from a previous answer to get the next page.

**Output.** The output is the JSON answer of YouTube, with the list of `items`. If YouTube sends no body, the output is `{ "success": true }`.

**Pagination.** Each run makes one request. The node does not follow `nextPageToken` by itself. For Search, pass the token from one answer to the **Page Token** field of the next run.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** None. The node only reads data.

**Limits.** The node does not retry. The YouTube Data API can return a quota error (HTTP 403), which the node reports with a message. The **Timeout** field sets the time limit for the request. It is 30 seconds by default and can be up to 300 seconds.

## Credentials

### YouTube access token (`youtube.accessToken`)

- **Access Token** (`accessToken`, secret): an OAuth 2.0 access token for the YouTube Data API v3. It comes from Google OAuth.

All operations of the node only read. Use a token with YouTube read access. The credential test calls `channels` with `mine=true`, which needs an authorized user.

Setup:

1. In Google Cloud, enable the [YouTube Data API v3](https://developers.google.com/youtube/v3) for your project.
2. Get an OAuth 2.0 access token for the YouTube Data API v3 from Google OAuth.
3. In zerodot, create a **YouTube access token** credential. Paste the token into **Access Token**.
4. Save the credential. The credential test checks the authorized channel.

## License

AGPL-3.0-only
