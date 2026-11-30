# @zerodot/postiz

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/postiz/postiz.svg" alt="Postiz logo" width="48" height="48">

Create, schedule, list, and delete social media posts with the [Postiz](https://postiz.com) Public API. Manage channels, upload media, read analytics, and make AI videos and clips.

## Install

In zerodot, go to **System > Nodes** and install **Postiz**.

Manual: install `@zerodot/postiz` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Credential

**Postiz API** (`postiz.api`):

- **API Key**: get it in Postiz under **Settings**. It goes in the `Authorization` header with no prefix. An OAuth app token (starts with `pos_`) also works. (secret)
- **Base URL**: optional. Empty means Postiz Cloud (`https://api.postiz.com/public/v1`). For a self-hosted server, use `https://your-domain/api`. The node adds `/public/v1` when it is not there.

The credential test calls `GET /is-connected`.

## Node

### Postiz (`postiz.api`)

Step node. Choose a **Resource** and an **Operation**.

| Resource     | Operations                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Post         | Create, Get Many, Delete, Delete by Group, Get Missing Content, Update Release ID, Change Status, Update Settings, Update Attachments                 |
| Channel      | Get Many, Delete, Get OAuth URL, Create Connect Link, Get Settings and Tools, Trigger a Tool, Check Connection, Get Connected Account, Find Free Slot |
| Group        | Get Many                                                                                                                                              |
| Analytics    | Get Channel Analytics, Get Post Analytics                                                                                                             |
| Notification | Get Many                                                                                                                                              |
| Media        | Upload File, Upload From URL, Get Status, Get Many                                                                                                    |
| Video        | Generate Video, Run Video Function                                                                                                                    |
| Clipping     | Create, Get, Get Many                                                                                                                                 |

A channel is an `integration` in the API.

### Create a post

The fields follow the Postiz API:

- **Type**: `draft`, `schedule`, or `now`.
- **Date**: UTC ISO date. Empty means now.
- **Short Link**, **Tags** (value and label).
- **Posts**: one entry for each channel. Each entry has a **Channel ID**, an optional **Group**, **Settings**, and **Content Items**.
- **Settings**: a list of key and value pairs. A value is a string, a number, a boolean, or JSON. Set `__type` to the platform, such as `x` or `linkedin`.
- **Content Items**: the text, an optional post ID, and **Images** (ID, path, optional alt text and video cover time).

Upload a file first with the **Upload File** operation of **Media**. Then use its `id` and `path` in **Images**.

### Notes

- **Get Many** of **Notification** counts pages from 1. Postiz counts from 0. The node does the change.
- **Upload File** reads a binary property of the input. The default name is `data`.
- **Adjust** scales the upload to the limits of the platforms. It runs in the background. Use **Get Status** to see when it is done.
- **Run Video Function** sends the extra parameters in `params`.

## Rate limits

Postiz limits the calls to the create post endpoint. The limit is a value for the whole server. Postiz Cloud allows about 100 calls each hour. A self-hosted server uses `API_LIMIT`. One call can have many posts. Use one call for many posts when you can. A rate limit gives an error with status 429.

## License

AGPL-3.0-only
