# @zerodot/bluesky

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/bluesky/bluesky.svg" alt="Bluesky logo" width="48" height="48">

Create posts, reply, search, and manage your profile on Bluesky. Use it to publish updates, read timelines, and interact with the AT Protocol network.

## Install

In zerodot, go to **System > Nodes** and install **Bluesky**.

Manual: install `@zerodot/bluesky` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Bluesky (`bluesky.api`)

- **Post**: create, get, delete, list by author
- **Profile**: get
- **Search**: search posts
- **Timeline**: get

Notes:

- **Create a post** creates an `app.bsky.feed.post` record through `com.atproto.repo.createRecord`. It requires **Text**. Optional **Languages** is a comma-separated list like `en,pt`. Optional **Reply To URI** and **Reply To CID** create a reply; if **Reply Root URI/CID** are omitted, the replied post is used as the thread root.
- **Get a post** uses `app.bsky.feed.getPosts` with the post AT URI.
- **Delete a post** uses `com.atproto.repo.deleteRecord`. The URI must point to an `app.bsky.feed.post` record.
- **List posts by author** uses `app.bsky.feed.getAuthorFeed` with **Actor**, **Limit**, and optional **Cursor**.
- **Get a profile** uses `app.bsky.actor.getProfile` with **Actor** (handle or DID).
- **Search posts** uses `app.bsky.feed.searchPosts` with **Query**, **Limit**, and optional **Cursor**.
- **Get timeline** uses `app.bsky.feed.getTimeline` for the signed-in account.
- The node creates an AT Protocol session for each run and sends authenticated XRPC requests to the configured service URL.

## Credentials

- **Bluesky app password** (`bluesky.appPassword`):
  - `identifier`: handle (for example `alice.bsky.social`) or DID. Required.
  - `appPassword`: app password created in Bluesky **Settings > App passwords**. Secret.
  - `service`: Bluesky/PDS service URL. Defaults to `https://bsky.social`.

## License

AGPL-3.0-only
