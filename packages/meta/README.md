# @zerodot/meta

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/meta/meta.svg" alt="Meta logo" width="48" height="48">

Publish reels, photos, carousels, stories, Facebook Page posts, and Threads posts with the Meta Graph API. Check Instagram publishing quotas and read account, Page, and profile details. A trigger starts a run for each Meta webhook event, including Facebook Lead Ads. Connect with a Meta access token.

## Install

In zerodot, go to **System > Nodes** and install **Meta**.

Manual: install `@zerodot/meta` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Meta (`meta.api`)

- **Instagram**: publish, create container, check container, publish container, get publishing quota, get account info
- **Facebook Page**: publish, get Page info
- **Threads**: publish, check container, publish container, get profile

**Instagram publish.** Set **Instagram Account ID** and a **Media Type**: Reel, Photo, Carousel, or Story. The node creates a media container, checks its status until it is `FINISHED`, and then publishes it. The output has `containerId` (the container) and `id` (the published post).

- **Reel** sends **Media URL** as the video. **Cover URL** is optional. **Share to Feed** is on by default.
- **Photo** sends **Media URL** as the image, with the **Caption**.
- **Story** sends **Media URL** with the **Caption**. An address that ends in `.mp4` or `.mov` is sent as `video_url`. Any other address is sent as `image_url`.
- **Carousel** creates one child container for each URL in **Media URLs**, in order. Each child is an image (`image_url`) or a video (`video_url`, with `media_type` `VIDEO`), chosen by the file extension of the address. The node waits until each video child is `FINISHED`. Then it creates the parent `CAROUSEL` container with the **Caption**, and its `children` are the IDs of the child containers. The node checks that there are at least 2 and at most 20 URLs before it makes any call.

**Create Container, Check Container, Publish Container.** Use these to run the steps yourself.

- **Create Container** gives `id`, the new container ID. It reads the same media type, media URL, and caption settings as Publish. For a carousel, it creates the child containers first and waits until each video child is `FINISHED`. With nothing set, it fails because **Media URL** is missing.
- **Check Container** takes **Container ID** and gives `id`, `status_code`, and `status`. `status_code` is `IN_PROGRESS`, `FINISHED`, `ERROR`, `EXPIRED`, or `PUBLISHED`.
- **Publish Container** takes **Container ID**, the ID of a finished container, and gives `id`, the published post.

**Get Publishing Quota.** Needs **Instagram Account ID**. It asks Meta for `config`, `quota_total`, and `quota_usage`, and gives Meta's answer. This shows how many posts the account can still publish in 24 hours (the limit is 50 to 100 posts).

**Get Account Info.** Gives `id`, `username`, `name`, `profile_picture_url`, `followers_count`, and `media_count`. **Instagram Account ID** is optional here. When it is empty, the node reads `/me`.

**Publish to a Facebook Page.** Set **Page ID** and a **Media Type**.

- **Text Post** needs **Text**. It sends the text as `message` to the feed of the Page.
- **Photo** sends **Media URL** as `url`, and the `caption` setting as the caption.
- **Video** sends **Media URL** as `file_url`, and the `caption` setting as the description.

The **Caption** field is shown for a Facebook photo or video. Text is not sent with a Facebook photo or video.

The output is Meta's answer, with the ID of the post.

**Get Facebook Page info.** Needs **Page ID**. It gives `id`, `name`, `username`, `fan_count`, `followers_count`, `link`, and `category`.

**Publish to Threads.** Set **Threads User ID** and a **Media Type**.

- **Text** needs **Text**, up to 500 characters according to the field description. The node publishes it right away.
- **Image** sends **Media URL** as `image_url`. **Text** is optional. The node publishes it right away.
- **Video** sends **Media URL** as `video_url`. **Text** is optional. The node waits until the video is `FINISHED`, then publishes it.
- **Carousel** creates one child container for each URL in **Media URLs**, in order, with `is_carousel_item`. A URL that ends in `.mp4` or `.mov` is a video, and any other URL is an image. Then it creates the `CAROUSEL` container with the child IDs as `children`. The node checks that there are at least 2 and at most 20 URLs. **Text** is optional and is sent with the carousel container. The node waits until each video child is `FINISHED`, and then until the carousel container is `FINISHED`, then publishes it.

The output of a Threads publish is `containerId` and `id`, the ID of the post.

**Check Container and Publish Container for Threads.** Check Container takes **Container ID** and gives `id`, `status`, and `error_message` when Meta sends one. Publish Container takes **Container ID**, the ID of a finished container. It also needs the **Threads User ID** (`threadsUserId`), which the editor shows for **Publish** and **Publish Container**. Without it the operation fails.

**Get Threads profile.** Gives `id`, `username`, `threads_profile_picture_url`, and `threads_biography`. It reads `/me`, so it needs no ID.

**Behavior notes**

- **Required fields.** The node checks the fields of the chosen media type. A reel without **Media URL** fails before the call. Each operation names the field it needs in its error message.
- **Media URLs.** The field descriptions say the address must be public and use HTTPS, for example an S3 object or a CDN link. Meta downloads the file itself. The node does not check the address or download the file.
- **Captions and text.** The node does not check the length of a caption or text. The field descriptions give the limits: 2200 characters for an Instagram caption, and 500 characters for Threads text.
- **Carousel items.** A carousel takes 2 to 20 URLs. Each item is one child container, so a carousel run makes one call per item before the parent call.
- **Waiting.** Instagram publish and Threads video or carousel publish wait for the container. A carousel also waits for each video child, including in Instagram Create Container. The wait checks the status every **Poll Interval** (5000 ms by default, 1000 to 60000 ms). It stops after **Max Wait** (300000 ms by default, up to 3600000 ms, one hour). A status of `ERROR` or `EXPIRED` stops the run at once.
- **Timeouts.** Each Graph call stops after **timeoutMs** (30000 by default, up to 300000). Status checks during a wait use the same timeout, up to 60 seconds.
- **Retries.** The node does not retry a failed call.
- **Errors.** A Graph error gives the call that failed, the HTTP status, and Meta's message. For some codes, such as `190` (invalid token) and `200` (missing permission), the message adds a short hint.
- **API version.** Graph calls use **API Version** (`v23.0` by default). Threads calls always use `graph.threads.net` with version `v1.0`.
- **Pagination.** The node does not page through results.
- **Binary data.** The node does not read or write binary data. Media is sent as a URL.
- **Destructive operations.** The node has no delete or edit operation. A publish creates a public post.
- **API limits.** The node does not check Meta's rate limits. It returns the Graph error. Use **Get Publishing Quota** to check the Instagram limit.

### Meta Trigger (`trigger.meta`)

The trigger receives Meta webhook events. It does not poll Meta.

- **Object**: Facebook Page, Instagram, or Threads. The event must be for this object.
- **Trigger On**: All Events, Comments, Mentions, Messages, Message Reactions, Story Insights, Feed, Live Comments, or Lead Ads. The default is Comments. The trigger starts a run only for the selected events. All Events accepts any event.

For each event, the trigger checks the signature, then checks the object and the selected events. It keeps only the entries of the payload that match. A run starts with `{ object, entry }` as its input. Each entry is the entry of the Meta payload, with its `changes`. A messaging event is seen as the field `messages`.

**Lead Ads.** When the event is `leadgen` and the trigger listens to Lead Ads or All Events, the trigger fetches the lead from the Graph API. The lead is added to the change as `value.lead`, with the fields `created_time`, `id`, `ad_id`, `ad_name`, `adset_id`, `adset_name`, `campaign_id`, `campaign_name`, `form_id`, `field_data`, `is_organic`, and `platform`. If the fetch fails, the change has no `lead` and the run still starts.

**Verification.** Meta checks the Callback URL with a GET request. The trigger answers with `hub.challenge` only when `hub.mode` is `subscribe` and `hub.verify_token` is the same as the **App Secret**. A wrong token gets 403. Other GET requests get 400.

**Event requests.** Each event request has an `X-Hub-Signature-256` header. The trigger checks it against the raw body, with the **App Secret**. A request with a wrong or missing signature gets 401 and starts no run.

**First run.** When the workflow is activated, the trigger needs an **App Secret** in the credential, and it calls `/me` with the access token. It does not read old events. It only receives the events that Meta sends after the webhook is subscribed.

## Credentials

### Meta Graph API (`meta.api`)

- **Access Token** (`accessToken`): required and secret. A long-lived User or Page access token. The field description names the Graph API Explorer and `/oauth/access_token` as sources.
- **App Secret** (`appSecret`): optional and secret. The App secret of the Meta app. Only the trigger needs it.

The credential test calls `/v23.0/me` with the fields `id` and `name`. It does not check permissions. When Meta refuses a call for missing permission (code `200`), the error includes a hint.

Give the token the permissions of the platforms that you use:

- Instagram: `instagram_basic`, `instagram_content_publish`
- Facebook Pages: `pages_read_engagement`, `pages_manage_posts`
- Threads: `threads_basic`, `threads_content_publish`

Setup:

1. Create an app of type Business at [developers.facebook.com/apps](https://developers.facebook.com/apps).
2. Add the products that you need: Instagram Graph API, Pages, and Threads API.
3. Make a long-lived access token with the permissions above. Use the Graph API Explorer, or `/oauth/access_token`. For Facebook Page posts, use a **Page access token** (`/me/accounts` gives it).
4. Paste the token into **Access Token**.
5. For the trigger, open **App Settings > Basic**, copy the **App Secret**, and paste it into **App Secret**.
6. Get the IDs that the nodes need:
   - **Instagram Account ID**: from `/me/accounts`. The account must be a Business or Creator account that is linked to a Facebook Page.
   - **Page ID**: from `/me/accounts`.
   - **Threads User ID**: use the Get Threads profile operation.
7. For the trigger, activate the workflow. Then open the Webhooks settings of the app. Set the Callback URL to the webhook URL of the trigger, and set the Verify Token to the App Secret. Subscribe to the object.

## License

AGPL-3.0-only
