# @zerodot/post-bridge

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/post-bridge/post-bridge.svg" alt="Post Bridge logo" width="48" height="48">

Publish and schedule social media posts with [Post Bridge](https://www.post-bridge.com). Upload media, manage social accounts, and read post results and analytics. The node uses the Post Bridge REST API (`https://api.post-bridge.com/v1`).

## Install

In zerodot, go to **System > Nodes** and install **Post Bridge**.

Manual: install `@zerodot/post-bridge` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Post Bridge (`post-bridge.api`)

- **Post**: create, get many, get, update, delete
- **Media**: upload, create upload URL, get many, get, delete
- **Social Account**: get many, get, disconnect, create connect link, search Instagram audio
- **Post Result**: get many, get
- **Analytics**: get many, get, get daily, sync

Notes:

- **Create** a post can publish now, publish at a date and time, use the next queue slot, or save a draft.
- **Platform Configurations** is a JSON object with one key for each platform. For example: `{"tiktok":{"privacy_status":"private"}}`. See the Post Bridge API reference for the fields of each platform.
- **Account Configurations** is a JSON object with `account_configurations`. It changes the caption or media for single accounts.
- **Update** a scheduled post: set **Publish** to **At a Date and Time** and give the time again. If you do not, Post Bridge publishes the post now.
- **Media > Upload** takes a file from the `binary` data of the input. It asks Post Bridge for an upload URL, then sends the file with PUT. The output has `media_id`. Use this ID in **Media IDs** of a post.
- **Post > Create** can also upload files. Put the names of the binary properties in **Binary Properties**. The node adds the new media IDs to the post.
- **Create Upload URL** gives you `media_id` and `upload_url`. You send the file yourself. Use it when the file is not in the input.
- Media types for upload: PNG, JPEG, MP4, QuickTime, and PDF.
- **Get many** follows the pages of the API. Turn on **Return All** to get all pages. The limit is 5000 items.
- **Sync** analytics works for TikTok, YouTube, and Instagram. Post Bridge allows one sync every 30 minutes.
- The API allows 10 calls each second for each key.
- Post Bridge removes links from captions for X (Twitter).

## Credential

**Post Bridge API** (`post-bridge.api`):

- **API Key**: the API key of your Post Bridge account (secret)
- **Base URL**: optional. Empty means `https://api.post-bridge.com`.

## License

AGPL-3.0-only
