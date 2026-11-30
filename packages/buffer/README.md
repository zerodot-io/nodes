# @zerodot/buffer

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/buffer/buffer.svg" alt="Buffer logo" width="48" height="48">

Create, schedule, edit, and delete social media posts in Buffer. Manage ideas, tags, notes, snippets, post templates, and content items. Read channels, organizations, and post metrics.

This package uses the current Buffer GraphQL API (`https://api.buffer.com`). It does not use the old REST API (`api.bufferapp.com`), which is deprecated.

## Install

In zerodot, go to **System > Nodes** and install **Buffer**.

Manual: install `@zerodot/buffer` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Buffer (`buffer.api`)

- **Account**: get
- **Organization**: get many, get configuration
- **Channel**: get, get many, get daily posting limits, shorten link
- **Post**: create, get, get many, update, delete, publish now, move in queue, get aggregated metrics
- **Idea**: create, get many, get groups
- **Tag**: create, get, get many, update, delete
- **Content Item**: create, create draft, get, get many, update, update draft, promote draft to posts, delete, add post, remove post
- **Note**: create, get many, update, delete
- **Team Member**: get many (members that a Note can mention)
- **Snippet**: create, get many, update, delete
- **Post Template**: create, get, get many, update, delete
- **Asset**: get many
- **Pinterest Board**: create, refresh
- **Instagram Audio**: get, search, get trending, get catalog, search catalog

Notes:

- Each operation is one GraphQL query or mutation. Most IDs come from other operations. Use **Organization > Get Many** to find the **Organization ID**. Use **Channel > Get Many** to find a **Channel ID**.
- **Create** a post needs a **Channel ID**. **Mode** is **Add To Queue** by default. If you set **Due At** and no mode, the node uses **Custom Scheduled**. **Scheduling Type** is **Automatic** by default. Use **Save To Draft** to keep the post as a draft.
- Buffer does not host files. **Image URLs**, **Video URL**, and **Assets (JSON)** need public URLs. **Assets (JSON)** is an array. Each entry has one of `image`, `video`, or `document`.
- **Metadata (JSON)** has options for one network, for example `{"instagram":{"type":"post","shouldShareToFeed":true}}`. A thread uses the `thread` field of the network.
- **Additional Input (JSON)** adds fields to the input of the call, for fields that the node has no field for.
- **Update** a post changes only the fields that you set. An empty **Text** keeps the text.
- **Get many** uses the cursors of the API. Turn on **Return All** to get all pages. The limit is 5000 items.
- Buffer answers an error of a mutation with HTTP 200. The node turns this error into a node error with the message of Buffer.
- Some operations are marked **Experimental** or **Preview** in the Buffer documentation (content items, notes, tags, snippets, team members, assets, post templates, Pinterest boards, Instagram audio, move in queue, publish now, get configuration). Buffer can change them with no warning.
- The Instagram audio operations need a channel that uses Facebook Login.
- **Get aggregated metrics** is for personal API keys only, and the range is 365 days at most.

## Credentials

- **Buffer API key** (`buffer.apiKey`):
  - `apiKey`: the API key. Secret. Make it in Buffer at **Settings > API** (`https://publish.buffer.com/settings/api`). An OAuth 2.0 access token also works in this field.
  - `server`: the API address. Empty means `https://api.buffer.com`.

The key acts for your own Buffer account. It can use all organizations and channels of the account. The API is on all Buffer plans, including Free.

## Limits

The limits depend on the plan. A key makes requests in three windows that all keys and connections share:

| Plan       | API keys | 15 minutes | 24 hours | 30 days                             |
| ---------- | -------- | ---------- | -------- | ----------------------------------- |
| Free       | 1        | 150        | 600      | 1,000 for each channel, to 3,000    |
| Essentials | 3        | 450        | 1,800    | 3,000 for each channel, to 30,000   |
| Team       | 5        | 1,500      | 6,000    | 10,000 for each channel, to 100,000 |

When a limit is reached, Buffer answers with status 429.

## License

AGPL-3.0-only
