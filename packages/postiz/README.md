# @zerodot/postiz

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/postiz/postiz.svg" alt="Postiz logo" width="48" height="48">

Create, schedule, and delete social media posts, manage channels, upload media, and read analytics with Postiz. Make videos and clips, and read notifications. Connect with a Postiz API key. Works with Postiz Cloud and self-hosted Postiz.

## Install

In zerodot, go to **System > Nodes** and install **Postiz**.

Manual: install `@zerodot/postiz` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Postiz (`postiz.api`)

- **Post**: create, get many, delete, delete by group, get missing content, update release ID, change status, update settings, update attachments
- **Channel**: get many, delete, get OAuth URL, create connect link, get settings and tools, trigger a tool, check connection, get connected account, find free slot
- **Group**: get many
- **Analytics**: get channel analytics, get post analytics
- **Notification**: get many
- **Media**: upload file, upload from URL, get status, get many
- **Video**: generate, run function
- **Clipping**: create, get, get many

The node calls a channel an **integration** in the Postiz API. The node uses the word **channel**, as the Postiz app does.

**Post create.** Set **Type**: **Draft** saves the post without publishing it, **Schedule** publishes it at **Date**, and **Now** publishes it at once. **Date** is a UTC time in ISO format, for example `2026-12-14T10:00:00.000Z`. An empty date means now. A draft needs no entries in **Posts**. Any other type needs at least one entry.

Each entry in **Posts** is one channel. Set its **Channel ID**. Each entry also has a list of content items with the text (`content`), an optional ID of an existing post to update, and a list of media (`image`). **Group** links related posts. The settings of an entry are a list of keys, each with a value type: `string`, `number`, `boolean`, or `json`. A `json` value is read as JSON. If it is not JSON, it is sent as text. Set the `__type` key to the platform, such as `x` or `linkedin`.

To post media, upload the file first with **Upload File** or **Upload From URL**. Then use its `id` and `path` in the media list.

**Tags** is a list of tags, each with a value and a label. **Short Link** turns on short links. **Order** and **Interval** are sent as given. **Interval** is sent to the API as `inter`.

**Get many posts.** Set **Start Date (UTC)** and **End Date (UTC)**, both in ISO format. **Customer** limits the answer to one customer group. Get many channels also uses **Customer**.

**Post changes.** These work on a post with the post ID.
- **Delete** removes the post. Posts of the same group are removed too.
- **Delete by Group** removes all posts of a group. Set **Group**.
- **Get Missing Content** gives recent content from the platform for a post with no release ID.
- **Update Release ID** links a post to its published content. Set **Release ID**. Get the ID from **Get Missing Content**.
- **Change Status** moves a post between **Draft** and **Schedule**. Draft stops the publishing of the post.
- **Update Settings** merges the keys of **Settings (JSON)** into the post. Only these keys change. The value must be a JSON object. Use it only for a post that is not published.
- **Update Attachments** replaces the media of the post with the list in **Attachments**. An empty list removes all media. Use it only for a post that is not published.

**Channels.** **Get Many** gives the channel IDs for the other operations. **Get OAuth URL** needs **Platform**, for example `x`, `linkedin`, `facebook`, `instagram`, or `youtube`. **Refresh Channel ID** makes Postiz refresh the token of that channel. **Create Connect Link** makes a link that lets a person connect a channel. The link works for 1 hour. **Redirect URL** sets where the person goes after the connect.

**Trigger a tool.** Set **Method Name** and, if the tool needs input, **Data (JSON)**. The data must be a JSON object. Values that are not text are sent as JSON text. Get the tool names with **Get Settings and Tools**.

**Find Free Slot** gives the next free time slot of a channel.

**Analytics.** **Days** sets how many days to look back. The default is 7. Channel analytics use **Channel ID**. Post analytics use **Post ID**.

**Notifications and lists.** **Page** starts at 1. A page has 100 notifications. The node sends page 0 to the API for page 1. Media files have 18 per page. Clippings have 20 per page. Set **Page** to read the next page.

**Media search.** **Search** on **Get Many** media keeps only the files with this text in the original name.

**Upload file.** The node reads the file from the binary property named in **Binary Property**. The default is `data`. The file is sent as a multipart upload. **Adjust** asks Postiz to scale the file to the limits of the platforms. Adjust runs in the background. Use **Get Status** with the media ID to see when it is done.

**Upload from URL.** Set **URL** to a public file. **Adjust** works as in the upload.

**Attachments.** The list has one item for each file. Each item needs an `id` and a `path` from an upload. `alt` is the text for screen readers. `thumbnailTimestamp` sets the millisecond of the cover frame of a video.

**Generate video.** Set **Video Type** (`image-text-slides` by default, or `veo3`) and **Output Format** (vertical or horizontal). **Custom Parameters** are key and value pairs. A value that is JSON is sent as JSON, for example `[{"id":"...","path":"..."}]`.

**Run video function.** Set **Function Name**, **Identifier** (the video type), and optionally **Additional Parameters**.

**Clipping.** Set **URL** to a YouTube video. **Clips** is the most clips to make, from 1 to 10. The default is 5. **Fit** is **Blur** (the whole picture over a blurred copy of itself) or **Crop** (the middle of the picture). **Channel IDs** takes up to 20 channel IDs, with commas between. Postiz makes a draft for each clip on each channel. Without channel IDs the clips go only to the media library.

**Output.** The node returns the JSON answer of Postiz on the `out` port. For an answer with no body, for example after a delete, the output is `{ "success": true }`.

**Pagination.** The node sends one request. Use **Page** to get other pages.

**Rate limits.** Postiz limits the calls to the create post endpoint. The limit is one value for the whole server. Postiz Cloud allows about 100 calls each hour. A self-hosted server uses `API_LIMIT`. One call can have many posts, so use one call for many posts when you can. A rate limit gives an error with status 429. The node does not retry.

**Destructive operations.** **Delete** removes a post and its group. **Delete by Group** removes every post of a group. **Delete** on a channel sends a delete request for the channel.

**Errors.** A failed call stops the run with the status and the message of Postiz. The message also has a hint for 400, 401, 402, 403, 404, 413, 429, and 500. For 429 the wait time from the `Retry-After` header is added when Postiz sends it. The API key is never part of an error message.

**Timeout.** **Timeout (ms)** sets the time limit of one call. The default is 30000. The range is 1000 to 600000.

## Credentials

- **Postiz API** (`postiz.api`): two fields.
  - **API Key** (`apiKey`, secret): the key from the Postiz settings. An OAuth app token that starts with `pos_` also works. It goes in the `Authorization` header with no prefix. Required.
  - **Base URL** (`baseUrl`): empty means Postiz Cloud (`https://api.postiz.com/public/v1`). For a self-hosted server, enter the address of the server, for example `https://your-domain/api`. The node adds `/public/v1` to the address when it is not there. It must start with `http://` or `https://`.

zerodot tests the credential with a call to `GET /is-connected`. The test fails when Postiz says the key is not connected.

Setup:

1. In Postiz, open **Settings** and copy your API key.
2. In zerodot, create a **Postiz API** credential and paste the key into **API Key**.
3. For a self-hosted server, enter its address in **Base URL**. Leave it empty for Postiz Cloud.

## License

AGPL-3.0-only
