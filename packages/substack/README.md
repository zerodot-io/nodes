# @zerodot/substack

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/substack/substack.svg" alt="Substack logo" width="48" height="48">

Get the metadata of a Substack publication and list its recent posts. The node reads the public RSS feed of the publication. It is read-only and needs no credential. It does not use session cookies or internal Substack APIs.

## Install

In zerodot, go to **System > Nodes** and install **Substack**.

Manual: install `@zerodot/substack` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Substack (`substack.api`)

- **Publication**: Get
- **Post**: Get Many

**Publication URL.** Both operations need **Publication URL** (`publicationUrl`). Enter the full URL or the custom domain of the publication, for example `https://example.substack.com` or `example.substack.com`. If there is no `https://` or `http://`, the node adds `https://`. The node removes a trailing slash. Other schemes, such as `ftp://`, are rejected. An empty value fails the run.

**Get.** Returns the publication:

- `title`
- `description`
- `link`
- `author`
- `image`
- `feedUrl`

A value that the feed does not have is left out. `feedUrl` is always set.

**Get Many.** Returns the latest posts of the feed, in the order of the feed. The output is `{ "posts": [...], "feedUrl": "..." }`. Set **Limit** (1 to 100, default 20) to set the number of posts. The node reads one feed and does not page. Each post has:

- `title`
- `link`
- `guid`
- `pubDate`
- `author`
- `description`, the description of the feed item, as it is
- `contentSnippet`, plain text made from the content of the item, or from its description. A longer text is cut to 280 characters, with `…` at the end

**Feed.** The node reads `<publication URL>/feed`. A publication URL that already ends in `/feed` is used as it is. Redirects are followed. A feed that is not valid XML, or has no RSS channel, fails the run.

**Errors.** When the feed returns an error, the run fails. The message has the status code and a short part of the response. For 401 and 403, the hint says the feed is not public. For 404, it says to check the publication URL. For 429, it says to try again later.

**Limits.** Each request stops after **Timeout** (`timeoutMs`, default 30000 ms, maximum 300000 ms). The node does not retry.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** None. The node only reads.

## Credentials

No credential is needed. The node reads public RSS feeds.

## License

AGPL-3.0-only
